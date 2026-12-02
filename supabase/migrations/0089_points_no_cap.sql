-- 0089_points_no_cap.sql
-- 교육포인트 보유 상한(10만) 없앰: 10만을 넘어도 계속 적립. 나머지 규칙(1회성 · 하루/월 한도 · 첫 주 출석)은 0085 그대로. 다시 실행해도 안전.

create or replace function public.grant_points(p_user uuid, p_reason text, p_ref text default '')
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  r public.point_rules;
  v_phone text;
  v_first_verified timestamptz;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_ref text := coalesce(p_ref, '');
  v_amount integer;
  v_cnt integer;
  v_onetime boolean := p_reason in ('phone_verified', 'profile', 'assessment', 'resume', 'first_apply', 'job_success');
  v_id uuid;
begin
  select phone, verified_at into v_phone, v_first_verified from public.point_phones where user_id = p_user;
  if v_phone is null then return 0; end if;

  perform pg_advisory_xact_lock(hashtext('points:' || p_user::text));

  select * into r from public.point_rules where reason = p_reason and enabled;
  if not found then return 0; end if;
  v_amount := r.amount;

  if v_onetime then
    v_ref := '';
    if exists (select 1 from public.point_onetime_claims where phone = v_phone and reason = p_reason) then
      return 0;
    end if;
  elsif p_reason = 'attendance' then
    v_ref := v_today::text;
    -- 번호가 처음 인증된 시각(가입 축하를 받은 때). 탈퇴해도 claims 는 남는다.
    select least(v_first_verified, min(claimed_at)) into v_first_verified
      from public.point_onetime_claims where phone = v_phone and reason = 'phone_verified';
    if v_first_verified > now() - interval '7 days' then
      select amount into v_amount from public.point_rules where reason = 'attendance_first_week' and enabled;
      v_amount := coalesce(v_amount, r.amount);
    end if;
  elsif p_reason = 'apply' then
    if v_ref = '' then return 0; end if;
    select count(*) into v_cnt from public.point_ledger
      where user_id = p_user and reason = 'apply' and amount > 0
        and (created_at at time zone 'Asia/Seoul')::date = v_today;
    if v_cnt >= 3 then return 0; end if;
    select count(*) into v_cnt from public.point_ledger
      where user_id = p_user and reason = 'apply' and amount > 0
        and created_at >= date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
    if v_cnt >= 40 then return 0; end if;
  else
    return 0;
  end if;

  -- 2026-12-02: 보유 상한(10만) 없앰 — 10만을 넘어도 계속 쌓인다.
  if v_amount <= 0 then return 0; end if;

  insert into public.point_ledger (user_id, amount, reason, ref_key, remaining, expires_at)
  values (p_user, v_amount, p_reason, v_ref, v_amount, now() + make_interval(days => r.expires_days))
  on conflict (user_id, reason, ref_key) where amount > 0 do nothing
  returning id into v_id;
  if v_id is null then return 0; end if;

  if v_onetime then
    insert into public.point_onetime_claims (phone, reason) values (v_phone, p_reason) on conflict do nothing;
  end if;
  return v_amount;
end;
$$;

revoke all on function public.grant_points(uuid, text, text) from public, anon, authenticated;
grant execute on function public.grant_points(uuid, text, text) to service_role;
