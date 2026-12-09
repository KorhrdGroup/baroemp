-- 0115_point_use_requests.sql
-- 교육포인트 쓰기(사용 신청) 1단계 (12/9 사용자 결정, 시안 draft/app-home points-use.tsx).
--  - 앱에서 "포인트 쓰고 상담 신청"을 누르면 신청한 만큼 포인트를 잠그고(장부에 음수 줄), 바로취업 관리자 상담 신청(consultation_requests)에
--    "[바로취업_포인트]" 머리로 한 줄을 넣는다. 한평생 오피스로 보내는 일은 2단계(연동 API 가 열리면, 코드의 forwardToOffice 자리).
--  - 관리자가 상담 뒤 "사용 처리"(used) 또는 "취소"(cancelled, 잠근 포인트 되돌림)를 누른다.
--  - 쓰는 곳 · 금액(시안 값): cert 자격증 발급비(한평생직업훈련) 1 · 2만P / credit 학점은행제 수강료(한평생원격교육원) 1 · 3 · 5 · 7 · 10만P.
--    화면 쪽 같은 값은 src/lib/points/use-places.ts — 바꿀 때 두 곳을 함께 고친다.
--  - 잠금 · 차감 · 되돌림은 적립(grant_points) · 관리자 지급/차감(admin_adjust_points)과 같은 회원 잠금('points:' || 회원 id)으로 한 줄로 세운다.
--  - 30일 자동 환원(expired)은 이번에 하지 않는다. 상태 값만 미리 둔다.
-- 다시 실행해도 안전하다(if not exists · create or replace · drop ... if exists). 함수는 서버(service_role)만.

create table if not exists public.point_use_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  place text not null check (place in ('cert', 'credit')),
  amount integer not null check (amount > 0 and amount % 10000 = 0),
  -- requested: 신청(포인트 잠김) · used: 상담 뒤 사용 처리 · cancelled: 취소(되돌림) · expired: 30일 지나 자동 환원(아직 안 씀)
  status text not null default 'requested' check (status in ('requested', 'used', 'cancelled', 'expired')),
  -- 관리자 상담 신청 한 줄. 상담 신청을 지워도 사용 신청은 남는다.
  consultation_request_id uuid references public.consultation_requests (id) on delete set null,
  -- 개인정보 제3자 제공 동의(받는 곳 = 쓰는 곳 기관). 동의 없이는 만들 수 없다.
  consent_at timestamptz not null,
  consent_version text not null check (char_length(consent_version) between 1 and 40),
  -- 잠글 때 어느 적립 줄에서 얼마를 깎았는지: [{ "id": 장부 id, "take": 깎은 양, "expires_at": 그 줄 소멸일 }]
  -- 취소하면 이 목록대로 원래 적립 줄에 되돌려 원래 소멸일을 지킨다.
  allocations jsonb not null default '[]'::jsonb,
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 한평생 오피스(학점은행제 문의 DB)로 보낸 결과(12/9). 보내기는 서버 코드(forwardToOffice)가 신청 직후 한다.
--  office_sent_at: 오피스가 받은 시각 · office_ref: 오피스 문의 id · office_error: 마지막 실패 이유(개인정보 없이 짧게). 관리자 화면에서 다시 보낼 수 있다
alter table public.point_use_requests add column if not exists office_sent_at timestamptz;
alter table public.point_use_requests add column if not exists office_ref text;
alter table public.point_use_requests add column if not exists office_error text;
-- 관리자가 취소한 신청을 오피스에도 알렸는지(오피스 화면의 "할인" 줄이 "취소됨"으로 바뀐다)
alter table public.point_use_requests add column if not exists office_cancel_sent_at timestamptz;

create index if not exists idx_point_use_requests_user on public.point_use_requests (user_id, created_at desc);
create index if not exists idx_point_use_requests_status on public.point_use_requests (status, created_at desc);
-- 같은 쓰는 곳에 처리 전 신청은 하나만(함수 안 검사와 별개로 DB 가 한 번 더 막는다).
create unique index if not exists uq_point_use_requests_open
  on public.point_use_requests (user_id, place)
  where status = 'requested';

-- 회원은 자기 신청만 읽는다. 쓰기(만들기 · 상태 바꾸기)는 아래 함수로만.
alter table public.point_use_requests enable row level security;
revoke all on table public.point_use_requests from public, anon, authenticated;
grant select on table public.point_use_requests to authenticated;
grant all on table public.point_use_requests to service_role;
drop policy if exists point_use_requests_select_own on public.point_use_requests;
create policy point_use_requests_select_own on public.point_use_requests
  for select to authenticated
  using (user_id = auth.uid());

/*
  사용 신청. 신청 id 를 돌려준다. 오류는 아래 코드로 던진다(메시지 = 코드, 화면이 코드별 한국어 문구로 바꾼다).
   point_use_invalid_place      : 쓰는 곳이 cert · credit 이 아님
   point_use_invalid_amount     : 그 쓰는 곳에서 고를 수 없는 금액
   point_use_consent_required   : 제3자 제공 동의 버전이 비었음
   point_use_not_member         : 회원(profiles)이 아님
   point_use_not_verified       : 포인트 휴대폰 인증(point_phones)을 안 함 · 번호 형식이 맞지 않음
   point_use_already_requested  : 같은 쓰는 곳에 처리 전 신청이 있음
   point_use_insufficient       : 지금 쓸 수 있는 잔액 < 금액
  모두 한 거래 안에서 일어나므로, 중간에 실패하면 차감 · 상담 신청 · 사용 신청이 함께 취소된다.
*/
create or replace function public.request_point_use(
  p_user uuid,
  p_place text,
  p_amount integer,
  p_name text,
  p_consent_version text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_label text;
  v_org text;
  v_allowed integer[];
  v_version text := btrim(coalesce(p_consent_version, ''));
  v_name text := left(coalesce(nullif(btrim(coalesce(p_name, '')), ''), '회원'), 50);
  v_phone text;
  v_balance integer;
  v_need integer;
  v_take integer;
  v_alloc jsonb := '[]'::jsonb;
  v_id uuid := gen_random_uuid();
  v_consult uuid;
  v_topic text;
  r record;
begin
  case p_place
    when 'cert' then
      v_label := '자격증 발급비'; v_org := '한평생직업훈련'; v_allowed := array[10000, 20000];
    when 'credit' then
      v_label := '학점은행제 수강료'; v_org := '한평생원격교육원'; v_allowed := array[10000, 30000, 50000, 70000, 100000];
    else
      raise exception using errcode = 'P0001', message = 'point_use_invalid_place';
  end case;
  if p_amount is null or not (p_amount = any (v_allowed)) then
    raise exception using errcode = 'P0001', message = 'point_use_invalid_amount';
  end if;
  if v_version = '' or char_length(v_version) > 40 then
    raise exception using errcode = 'P0001', message = 'point_use_consent_required';
  end if;
  if p_user is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception using errcode = 'P0001', message = 'point_use_not_member';
  end if;

  -- 적립 · 관리자 지급/차감과 같은 회원 잠금: 두 번 눌러도 한 줄로 서서, 두 번째는 아래 "이미 신청 중"에 걸린다.
  perform pg_advisory_xact_lock(hashtext('points:' || p_user::text));

  -- 연락처는 포인트 인증 번호(문자 인증한 번호)를 쓴다.
  select regexp_replace(phone, '\D', '', 'g') into v_phone from public.point_phones where user_id = p_user;
  if v_phone is null or v_phone !~ '^0[0-9]{8,10}$' then
    raise exception using errcode = 'P0001', message = 'point_use_not_verified';
  end if;

  if exists (
    select 1 from public.point_use_requests
    where user_id = p_user and place = p_place and status = 'requested'
  ) then
    raise exception using errcode = 'P0001', message = 'point_use_already_requested';
  end if;

  v_balance := public.point_balance(p_user);
  if v_balance < p_amount then
    raise exception using errcode = 'P0001', message = 'point_use_insufficient';
  end if;

  -- 소멸이 가까운 적립분부터 깎는다(0107 admin_adjust_points 와 같은 방식). 깎은 줄 · 양은 allocations 에 남겨 취소 때 되돌린다.
  v_need := p_amount;
  for r in
    select id, remaining, expires_at from public.point_ledger
    where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now())
    order by expires_at asc nulls last, created_at asc
    for update
  loop
    exit when v_need <= 0;
    v_take := least(r.remaining, v_need);
    update public.point_ledger set remaining = remaining - v_take where id = r.id;
    v_alloc := v_alloc || jsonb_build_array(jsonb_build_object('id', r.id, 'take', v_take, 'expires_at', r.expires_at));
    v_need := v_need - v_take;
  end loop;
  if v_need > 0 then
    -- 잠금 안이라 잔액 확인과 어긋날 수 없지만, 혹시라도 모자라면 전부 되돌린다.
    raise exception using errcode = 'P0001', message = 'point_use_insufficient';
  end if;

  insert into public.point_ledger (user_id, amount, reason, ref_key, remaining, expires_at, memo)
  values (p_user, -p_amount, 'use_request', v_id::text, 0, null, v_label || ' · ' || v_org);

  -- 바로취업 관리자 상담 신청에 한 줄(유입 "바로취업_포인트"는 내용 머리로 표시). 횟수 제한 · 덧붙이기(submit_consultation_request)는 쓰지 않는다
  -- — 포인트 신청은 위 잠금 · "이미 신청 중" 검사로 이미 막혀 있고, 다른 상담 글 뒤에 덧붙으면 관리자가 놓친다.
  v_topic := '[바로취업_포인트] ' || v_label || ' · ' || to_char(p_amount, 'FM999,999,999') || 'P 사용 신청 (' || v_org || ')'
    || E'\n상담 뒤 관리자 > 포인트 관리 > 사용 신청에서 "사용 처리" 또는 "취소"를 눌러 주세요. 신청 번호 ' || v_id::text;
  insert into public.consultation_requests (user_id, name, phone, channel, topic)
  values (p_user, v_name, v_phone, 'phone', v_topic)
  returning id into v_consult;

  insert into public.point_use_requests (id, user_id, place, amount, status, consultation_request_id, consent_at, consent_version, allocations)
  values (v_id, p_user, p_place, p_amount, 'requested', v_consult, now(), v_version, v_alloc);

  return v_id;
end;
$$;

/*
  관리자 처리: 'used'(사용 처리) | 'cancelled'(취소 · 잠근 포인트 되돌림). 'requested' 일 때만 바꾼다.
  결과 jsonb: { ok, error?, status?, duplicate?, balance? }
   error: invalid_decision | not_admin | not_found | already_decided(지금 status 를 함께)
  되돌림: 잠글 때 깎은 원래 적립 줄(allocations)에 그대로 돌려 원래 소멸일을 지킨다(이미 소멸일이 지난 줄이면 돌려도 바로 소멸로 셈).
    원래 줄을 찾지 못한 몫만 되돌림 줄 자체에 남은 양으로 넣고, 유효기간은 깎았던 줄 중 가장 늦은 소멸일
    (그 날도 지났으면 30일, 소멸일이 하나도 없으면 1년). 정상이라면 이 몫은 늘 0 이다.
    되돌림 줄(reason 'use_cancel', +금액, ref_key = 신청 id)은 내역에 "사용 취소 · 되돌림"으로 보이고, 같은 신청에 두 번 생기지 않는다.
*/
create or replace function public.admin_decide_point_use(
  p_request uuid,
  p_admin uuid,
  p_decision text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_req public.point_use_requests;
  v_left integer := 0;
  v_latest timestamptz;
  v_take integer;
  v_exp timestamptz;
  v_n integer;
  a jsonb;
begin
  if p_decision is null or p_decision not in ('used', 'cancelled') then
    return jsonb_build_object('ok', false, 'error', 'invalid_decision');
  end if;
  -- 처리한 사람이 지금도 관리자인지 DB 에서 한 번 더 확인한다(0107 과 같은 기준).
  if p_admin is null or not exists (
    select 1 from public.profiles where id = p_admin and role in ('ADMIN', 'SUPER_ADMIN')
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_admin');
  end if;

  select user_id into v_user from public.point_use_requests where id = p_request;
  if v_user is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  perform pg_advisory_xact_lock(hashtext('points:' || v_user::text));

  select * into v_req from public.point_use_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_req.status <> 'requested' then
    if v_req.status = p_decision then
      -- 두 번 누름 · 재전송: 이미 같은 처리가 됐다.
      return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_req.status, 'balance', public.point_balance(v_user));
    end if;
    return jsonb_build_object('ok', false, 'error', 'already_decided', 'status', v_req.status);
  end if;

  if p_decision = 'cancelled' then
    for a in select value from jsonb_array_elements(v_req.allocations)
    loop
      v_take := coalesce((a->>'take')::integer, 0);
      v_exp := nullif(a->>'expires_at', '')::timestamptz;
      if v_take <= 0 then continue; end if;
      if v_exp is not null and (v_latest is null or v_exp > v_latest) then v_latest := v_exp; end if;
      update public.point_ledger
        set remaining = remaining + v_take
        where id = (a->>'id')::uuid and user_id = v_user and amount > 0 and remaining + v_take <= amount;
      get diagnostics v_n = row_count;
      if v_n = 0 then v_left := v_left + v_take; end if;
    end loop;
    -- allocations 합이 금액보다 적으면(있을 수 없지만) 모자란 몫도 되돌림 줄에 남긴다.
    v_left := v_left + greatest(0, v_req.amount - coalesce((
      select sum((x->>'take')::integer) from jsonb_array_elements(v_req.allocations) x
    ), 0));

    insert into public.point_ledger (user_id, amount, reason, ref_key, remaining, expires_at, memo, created_by)
    values (
      v_user, v_req.amount, 'use_cancel', p_request::text, v_left,
      case
        when v_left <= 0 then null
        when v_latest is null then now() + interval '365 days'
        when v_latest > now() then v_latest
        else now() + interval '30 days'
      end,
      '사용 신청 취소 · 되돌림', p_admin
    )
    on conflict (user_id, reason, ref_key) where amount > 0 do nothing;
  end if;

  update public.point_use_requests
    set status = p_decision, decided_at = now(), decided_by = p_admin
    where id = p_request;

  return jsonb_build_object('ok', true, 'status', p_decision, 'balance', public.point_balance(v_user));
end;
$$;

/*
  0107 합계 · 회원별 목록을 되돌림 줄에 맞춘다. 본문은 0107 그대로, 두 곳만 다르다:
   - 쌓인 총액(earned)에서 되돌림 줄(use_cancel)을 뺀다 — 되돌림은 새로 쌓인 포인트가 아니다.
   - 쓰인 총액(used · spent)에서 되돌림만큼 뺀다 — 취소된 신청은 쓴 것이 아니다.
  그래서 earned = used + admin_deducted + expired + balance 가 그대로 맞는다.
  처리 전 신청(requested)으로 잠근 포인트는 "쓰인 총액"에 들어간다(잔액에서 빠져 있으므로).
*/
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
    coalesce(sum(amount) filter (where amount > 0 and reason <> 'use_cancel'), 0)::bigint,
    coalesce(sum(amount) filter (where amount > 0 and reason = 'admin_grant'), 0)::bigint,
    (coalesce(-sum(amount) filter (where amount < 0 and reason <> 'admin_deduct'), 0)
      - coalesce(sum(amount) filter (where amount > 0 and reason = 'use_cancel'), 0))::bigint,
    coalesce(-sum(amount) filter (where amount < 0 and reason = 'admin_deduct'), 0)::bigint,
    coalesce(sum(remaining) filter (where remaining > 0 and expires_at is not null and expires_at <= now()), 0)::bigint,
    coalesce(sum(remaining) filter (where remaining > 0 and (expires_at is null or expires_at > now())), 0)::bigint,
    count(distinct user_id)::bigint,
    count(distinct user_id) filter (where remaining > 0 and (expires_at is null or expires_at > now()))::bigint
  from l;
$$;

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
      sum(l.amount) filter (where l.amount > 0 and l.reason <> 'use_cancel') as earned,
      coalesce(-sum(l.amount) filter (where l.amount < 0), 0)
        - coalesce(sum(l.amount) filter (where l.amount > 0 and l.reason = 'use_cancel'), 0) as spent,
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

revoke all on function public.request_point_use(uuid, text, integer, text, text) from public, anon, authenticated;
revoke all on function public.admin_decide_point_use(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_point_totals() from public, anon, authenticated;
revoke all on function public.admin_point_members(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.request_point_use(uuid, text, integer, text, text) to service_role;
grant execute on function public.admin_decide_point_use(uuid, uuid, text) to service_role;
grant execute on function public.admin_point_totals() to service_role;
grant execute on function public.admin_point_members(text, uuid, integer, integer) to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 일반 상담 신청(submit_consultation_request, 0091)이 포인트 사용 신청 줄과 섞이지 않게 (12/9 Opus 리뷰).
--  - 같은 번호의 24시간 안 처리 전 신청에 "다시 보낸 내용"을 덧붙이는데, 그 줄이 "[바로취업_포인트]" 줄이면
--    일반 상담이 포인트 신청 꼬리에 붙어 관리자가 놓친다 → 덧붙일 줄 찾기에서 포인트 줄을 뺀다.
--  - 번호 · 회원당 하루 3건 횟수에서도 포인트 줄은 세지 않는다(포인트 신청 때문에 일반 상담이 막히지 않게).
--  포인트 줄 판단은 left(topic, 10) — like 는 "_" 를 아무 글자로 읽어 "[바로취업X포인트]" 도 걸린다.
--  나머지는 운영 정의(0091) 그대로다. create or replace 라 권한(서버만)은 그대로 남는다.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.submit_consultation_request(
  p_user uuid, p_anonymous_id text, p_name text, p_phone text, p_channel text, p_topic text, p_ip_hash text,
  out result text, out out_id uuid
)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cnt integer;
  v_topic text;
  v_name text;
  v_channel text;
  v_extra text;
begin
  perform pg_advisory_xact_lock(hashtext('consultation_requests'));

  select id into out_id from public.consultation_requests
    where phone = p_phone and status = 'new' and created_at > now() - interval '24 hours'
      and left(topic, 10) <> '[바로취업_포인트]'
    order by created_at desc limit 1;
  if out_id is not null then
    select topic, name, channel into v_topic, v_name, v_channel from public.consultation_requests where id = out_id;
    if v_name = p_name and v_channel = p_channel and position(btrim(p_topic) in v_topic) > 0 then
      result := 'duplicate';
      return;
    end if;
    v_extra := '[다시 보낸 내용'
      || case when v_name <> p_name then ' · 이름 ' || p_name else '' end
      || case when v_channel <> p_channel then ' · ' || case p_channel when 'phone' then '전화' when 'video' then '화상' when 'in_person' then '방문' else '채팅' end || ' 상담' else '' end
      || '] ' || btrim(p_topic);
    if position(v_extra in v_topic) > 0 then
      result := 'duplicate';
      return;
    end if;
    v_topic := v_topic || E'\n\n' || v_extra;
    if char_length(v_topic) > 2000 then
      result := 'limited';
      return;
    end if;
    update public.consultation_requests set topic = v_topic where id = out_id;
    result := 'duplicate';
    return;
  end if;

  select count(*) into v_cnt from public.consultation_requests
    where phone = p_phone and created_at > now() - interval '24 hours'
      and left(topic, 10) <> '[바로취업_포인트]';
  if v_cnt >= 3 then result := 'limited'; return; end if;

  if p_user is not null then
    select count(*) into v_cnt from public.consultation_requests
      where user_id = p_user and created_at > now() - interval '24 hours'
        and left(topic, 10) <> '[바로취업_포인트]';
    if v_cnt >= 3 then result := 'limited'; return; end if;
  end if;

  if p_ip_hash is not null then
    select count(*) into v_cnt from public.consultation_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
    if v_cnt >= 5 then result := 'limited'; return; end if;
    select count(*) into v_cnt from public.consultation_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '24 hours';
    if v_cnt >= 20 then result := 'limited'; return; end if;
  end if;

  insert into public.consultation_requests (user_id, anonymous_id, name, phone, channel, topic, ip_hash)
  values (p_user, p_anonymous_id, p_name, p_phone, p_channel, p_topic, p_ip_hash)
  returning id into out_id;
  result := 'created';
end;
$function$;
