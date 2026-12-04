-- 0107_admin_point_adjust.sql
-- 관리자 > 포인트 관리 (2026-12-04 이사님 요청 19 · 20 · 21번).
--  1) admin_adjust_points : 관리자가 직접 지급 · 차감(사유 필수). 누가(created_by) · 언제(created_at) · 왜(memo)를 장부에 남긴다.
--     - 차감은 지금 쓸 수 있는 잔액까지만(음수 불가). 소멸이 가까운 적립분부터 깎는다.
--     - 같은 회원의 적립(grant_points)과 같은 잠금('points:' || 회원 id)을 써서 동시에 처리돼도 잔액이 꼬이지 않는다.
--     - 화면이 한 번 누를 때마다 요청 번호(p_request_id)를 만들어 보낸다 → 두 번 눌리거나 다시 보내져도 한 번만 처리된다.
--  2) admin_point_totals  : 전체 쌓인 총액 · 쓰인 총액 · 소멸 · 잔액 합계(DB 에서 sum — 1,000줄 상한과 무관).
--  3) admin_point_members : 회원별 잔액 목록 · 검색(이름 · 전화번호) · 한 회원 요약.
-- 회원 수 · 합계는 다른 통계와 같이 `role = 'USER' and not is_test` 회원만 센다(테스트 · 직원 계정 제외).
-- 표는 새로 만들지 않는다(point_ledger 의 memo · created_by 열을 그대로 쓴다). RLS 는 그대로, 함수는 서버(service_role)만.
-- 다시 실행해도 안전하다(create or replace · if not exists).

-- 관리자 지급 · 차감 요청 번호는 한 번만 들어가게(두 번 눌러도 한 줄). 요청 번호는 화면이 만든 uuid 라 회원과 상관없이 유일하다.
create unique index if not exists uq_point_ledger_admin_request
  on public.point_ledger (ref_key)
  where reason in ('admin_grant', 'admin_deduct');

-- 지급 · 차감. 결과는 jsonb: { ok, error?, balance, amount?, duplicate? }
-- error: invalid_amount | memo_required | memo_too_long | not_admin | not_member | invalid_request | insufficient
create or replace function public.admin_adjust_points(
  p_user uuid,
  p_amount integer,
  p_memo text,
  p_admin uuid,
  p_request_id text,
  p_expires_days integer default 365
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_memo text := btrim(coalesce(p_memo, ''));
  v_req text := btrim(coalesce(p_request_id, ''));
  v_balance integer;
  v_need integer;
  v_take integer;
  r record;
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 10000000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;
  if v_memo = '' then
    return jsonb_build_object('ok', false, 'error', 'memo_required');
  end if;
  if char_length(v_memo) > 200 then
    return jsonb_build_object('ok', false, 'error', 'memo_too_long');
  end if;
  if char_length(v_req) < 8 or char_length(v_req) > 100 then
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;
  if p_expires_days is null or p_expires_days < 1 or p_expires_days > 3650 then
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;
  -- 처리한 사람이 지금도 관리자인지 DB 에서 한 번 더 확인한다.
  if p_admin is null or not exists (
    select 1 from public.profiles where id = p_admin and role in ('ADMIN', 'SUPER_ADMIN')
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_admin');
  end if;
  -- 포인트는 일반 회원(USER)에게만. (테스트 계정은 시험용으로 넣고 뺄 수 있게 허용 — 합계에서는 빠진다)
  if p_user is null or not exists (
    select 1 from public.profiles where id = p_user and role = 'USER'
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;

  -- 적립(grant_points)과 같은 회원 잠금: 지급 · 차감 · 적립이 한 줄로 서서 처리된다.
  perform pg_advisory_xact_lock(hashtext('points:' || p_user::text));

  -- 같은 요청이 이미 처리됐으면 다시 하지 않는다(두 번 누름 · 재전송).
  if exists (
    select 1 from public.point_ledger
    where ref_key = v_req and reason in ('admin_grant', 'admin_deduct')
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'balance', public.point_balance(p_user));
  end if;

  if p_amount > 0 then
    insert into public.point_ledger (user_id, amount, reason, ref_key, remaining, expires_at, memo, created_by)
    values (p_user, p_amount, 'admin_grant', v_req, p_amount, now() + make_interval(days => p_expires_days), v_memo, p_admin);
  else
    v_need := -p_amount;
    v_balance := public.point_balance(p_user);
    if v_balance < v_need then
      return jsonb_build_object('ok', false, 'error', 'insufficient', 'balance', v_balance);
    end if;
    -- 소멸이 가까운 적립분부터 깎는다(회원에게 가장 덜 손해).
    for r in
      select id, remaining from public.point_ledger
      where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now())
      order by expires_at asc nulls last, created_at asc
      for update
    loop
      exit when v_need <= 0;
      v_take := least(r.remaining, v_need);
      update public.point_ledger set remaining = remaining - v_take where id = r.id;
      v_need := v_need - v_take;
    end loop;
    insert into public.point_ledger (user_id, amount, reason, ref_key, remaining, expires_at, memo, created_by)
    values (p_user, p_amount, 'admin_deduct', v_req, 0, null, v_memo, p_admin);
  end if;

  return jsonb_build_object('ok', true, 'amount', p_amount, 'balance', public.point_balance(p_user));
end;
$$;

-- 전체 합계(테스트 · 직원 계정 제외).
--  earned         : 쌓인 총액(적립 + 관리자 지급)
--  admin_granted  : 그중 관리자 지급
--  used           : 쓰인 총액(할인 사용 등 — 관리자 차감 제외)
--  admin_deducted : 관리자 차감
--  expired        : 쓰지 않고 기한이 지나 사라진 양
--  balance        : 지금 쓸 수 있는 잔액 합계
-- earned = used + admin_deducted + expired + balance 가 맞아야 한다.
create or replace function public.admin_point_totals()
returns table (
  earned bigint,
  admin_granted bigint,
  used bigint,
  admin_deducted bigint,
  expired bigint,
  balance bigint,
  members_with_points bigint,
  members_with_balance bigint
)
language sql stable security definer set search_path = public
as $$
  with l as (
    select l.*
    from public.point_ledger l
    join public.profiles p on p.id = l.user_id
    where p.role = 'USER' and not p.is_test
  )
  select
    coalesce(sum(amount) filter (where amount > 0), 0)::bigint,
    coalesce(sum(amount) filter (where amount > 0 and reason = 'admin_grant'), 0)::bigint,
    coalesce(-sum(amount) filter (where amount < 0 and reason <> 'admin_deduct'), 0)::bigint,
    coalesce(-sum(amount) filter (where amount < 0 and reason = 'admin_deduct'), 0)::bigint,
    coalesce(sum(remaining) filter (where remaining > 0 and expires_at is not null and expires_at <= now()), 0)::bigint,
    coalesce(sum(remaining) filter (where remaining > 0 and (expires_at is null or expires_at > now())), 0)::bigint,
    count(distinct user_id)::bigint,
    count(distinct user_id) filter (where remaining > 0 and (expires_at is null or expires_at > now()))::bigint
  from l;
$$;

-- 회원별 잔액 목록.
--  p_user 를 주면 그 회원 한 명(테스트 계정이어도 — 상세 화면용).
--  p_query 를 주면 이름 · 전화번호(숫자만 비교)로 일반 회원 전체에서 찾는다(포인트가 0 인 회원도 — 지급하려고 찾을 때).
--  둘 다 없으면 포인트 기록이 있거나 포인트 인증을 마친 회원만, 잔액 많은 순.
-- total_count 는 페이지를 나누기 전 전체 줄 수.
create or replace function public.admin_point_members(
  p_query text default '',
  p_user uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  name text,
  phone text,
  email text,
  is_test boolean,
  verified boolean,
  balance bigint,
  earned bigint,
  spent bigint,
  expired bigint,
  last_at timestamptz,
  total_count bigint
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  return query
  with sums as (
    select
      l.user_id as uid,
      sum(l.amount) filter (where l.amount > 0) as earned,
      -sum(l.amount) filter (where l.amount < 0) as spent,
      sum(l.remaining) filter (where l.remaining > 0 and l.expires_at is not null and l.expires_at <= now()) as expired,
      sum(l.remaining) filter (where l.remaining > 0 and (l.expires_at is null or l.expires_at > now())) as balance,
      max(l.created_at) as last_at
    from public.point_ledger l
    group by l.user_id
  ),
  picked as (
    select
      p.id, p.name, p.phone, p.email, p.is_test,
      (pp.user_id is not null) as verified,
      coalesce(s.balance, 0)::bigint as balance,
      coalesce(s.earned, 0)::bigint as earned,
      coalesce(s.spent, 0)::bigint as spent,
      coalesce(s.expired, 0)::bigint as expired,
      s.last_at
    from public.profiles p
    left join sums s on s.uid = p.id
    left join public.point_phones pp on pp.user_id = p.id
    -- 테스트 계정은 목록 · 검색에서 빼고, 한 회원을 콕 집어 볼 때(p_user)만 보여 준다.
    where p.role = 'USER' and not (p.is_test and p_user is null)
      and (
        (p_user is not null and p.id = p_user)
        or (
          p_user is null
          and (
            case
              when v_q = '' then (s.uid is not null or pp.user_id is not null)
              else (
                position(v_q in lower(coalesce(p.name, ''))) > 0
                or (length(v_digits) >= 3 and position(v_digits in regexp_replace(coalesce(p.phone, ''), '\D', '', 'g')) > 0)
              )
            end
          )
        )
      )
  )
  select
    k.id, k.name, k.phone, k.email, k.is_test, k.verified,
    k.balance, k.earned, k.spent, k.expired, k.last_at,
    count(*) over ()::bigint
  from picked k
  order by k.balance desc, k.last_at desc nulls last, k.id
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_adjust_points(uuid, integer, text, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.admin_point_totals() from public, anon, authenticated;
revoke all on function public.admin_point_members(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_adjust_points(uuid, integer, text, uuid, text, integer) to service_role;
grant execute on function public.admin_point_totals() to service_role;
grant execute on function public.admin_point_members(text, uuid, integer, integer) to service_role;
