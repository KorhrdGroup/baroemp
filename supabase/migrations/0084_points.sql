-- 0084_points.sql
-- 한평생 교육포인트 (설계안 v2.2 · docs/superpowers/plans/2026-12-02-points-design.html).
-- - 휴대폰 문자 인증을 마친 회원만 적립. 계정당 번호 1개 · 번호당 계정 1개.
-- - 1포인트 = 1원, 출금 · 양도 없음. 기본 1년, 가입 축하(휴대폰 인증) 포인트는 90일 뒤 소멸.
-- - 지급 · 조회는 서버(service role)만. 다시 실행해도 안전하게.

-- 휴대폰 인증 목적에 'points' 추가
alter table public.phone_verifications drop constraint if exists phone_verifications_purpose_check;
alter table public.phone_verifications
  add constraint phone_verifications_purpose_check check (purpose in ('signup', 'find_id', 'find_password', 'points'));

-- 적립 규칙: 관리자가 금액 · 켜기/끄기를 바꾼다.
create table if not exists public.point_rules (
  reason text primary key,
  label text not null,
  amount integer not null check (amount >= 0),
  enabled boolean not null default true,
  expires_days integer not null default 365,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.point_rules (reason, label, amount, enabled, expires_days, sort) values
  ('phone_verified',        '휴대폰 인증 (가입 축하)', 10000, true,  90,  10),
  ('profile',               '희망조건 입력',           3000,  true,  365, 20),
  ('assessment',            '직업진단 완료',           5000,  true,  365, 30),
  ('resume',                '이력서 등록',             5000,  true,  365, 40),
  ('first_apply',           '첫 지원 보너스',          3000,  true,  365, 50),
  ('apply',                 '일자리 지원',             500,   true,  365, 60),
  ('attendance',            '출석',                    200,   true,  365, 70),
  ('attendance_first_week', '첫 주 출석',              1000,  true,  365, 71),
  ('job_success',           '취업 성공 인증',          10000, false, 365, 80)
on conflict (reason) do nothing;

-- 포인트용 인증 번호: 계정당 1개(PK), 번호당 1개(unique).
create table if not exists public.point_phones (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text not null unique,
  verified_at timestamptz not null default now(),
  changed_at timestamptz
);

-- 1회성 적립을 받은 번호. 회원과 묶지 않아 탈퇴해도 남는다 → 같은 번호로 재가입해도 다시 안 준다.
create table if not exists public.point_onetime_claims (
  phone text not null,
  reason text not null,
  claimed_at timestamptz not null default now(),
  primary key (phone, reason)
);

-- 포인트 장부. 적립(+)은 remaining 을 갖고, 사용 · 회수는 음수 줄로 남긴다.
create table if not exists public.point_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null,
  reason text not null,
  ref_key text not null default '',
  remaining integer not null default 0 check (remaining >= 0),
  expires_at timestamptz,
  memo text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists uq_point_ledger_grant on public.point_ledger (user_id, reason, ref_key) where amount > 0;
create index if not exists idx_point_ledger_user on public.point_ledger (user_id, created_at desc);

alter table public.point_rules enable row level security;
alter table public.point_phones enable row level security;
alter table public.point_onetime_claims enable row level security;
alter table public.point_ledger enable row level security;

-- 지금 쓸 수 있는 잔액(소멸 전 남은 양의 합).
create or replace function public.point_balance(p_user uuid)
returns integer
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(remaining), 0)::integer
  from public.point_ledger
  where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now());
$$;

-- 포인트 인증 번호 등록 · 교체. 'ok' | 'same' | 'taken' | 'too_soon'
create or replace function public.register_point_phone(p_user uuid, p_phone text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.point_phones;
begin
  perform pg_advisory_xact_lock(hashtext('point_phone:' || p_phone));
  if exists (select 1 from public.point_phones where phone = p_phone and user_id <> p_user) then
    return 'taken';
  end if;
  select * into v_row from public.point_phones where user_id = p_user;
  if not found then
    insert into public.point_phones (user_id, phone) values (p_user, p_phone);
    return 'ok';
  end if;
  if v_row.phone = p_phone then
    return 'same';
  end if;
  if coalesce(v_row.changed_at, v_row.verified_at) > now() - interval '30 days' then
    return 'too_soon';
  end if;
  update public.point_phones set phone = p_phone, changed_at = now() where user_id = p_user;
  return 'ok';
end;
$$;

-- 적립. 지급한 포인트(0 = 안 줌)를 돌려준다. 같은 (회원, 사유, 대상)은 한 번만.
-- p_reason: phone_verified · profile · assessment · resume · first_apply · job_success (1회성)
--           apply(p_ref = 공고 id, 하루 3건 · 월 40건) · attendance(p_ref 무시, 한국 날짜)
create or replace function public.grant_points(p_user uuid, p_reason text, p_ref text default '')
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  r public.point_rules;
  v_phone text;
  v_verified_at timestamptz;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_ref text := coalesce(p_ref, '');
  v_amount integer;
  v_balance integer;
  v_cnt integer;
  v_onetime boolean := p_reason in ('phone_verified', 'profile', 'assessment', 'resume', 'first_apply', 'job_success');
  v_id uuid;
begin
  select phone, verified_at into v_phone, v_verified_at from public.point_phones where user_id = p_user;
  if v_phone is null then return 0; end if;  -- 휴대폰 인증 전에는 적립 없음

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
    if v_verified_at > now() - interval '7 days' then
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

  -- 보유 상한 10만
  select public.point_balance(p_user) into v_balance;
  v_amount := least(v_amount, greatest(0, 100000 - v_balance));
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

revoke all on table public.point_rules, public.point_phones, public.point_onetime_claims, public.point_ledger from anon, authenticated;
revoke all on function public.point_balance(uuid) from public, anon, authenticated;
revoke all on function public.register_point_phone(uuid, text) from public, anon, authenticated;
revoke all on function public.grant_points(uuid, text, text) from public, anon, authenticated;
grant execute on function public.point_balance(uuid) to service_role;
grant execute on function public.register_point_phone(uuid, text) to service_role;
grant execute on function public.grant_points(uuid, text, text) to service_role;
