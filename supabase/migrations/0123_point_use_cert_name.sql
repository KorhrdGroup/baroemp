-- 0123_point_use_cert_name.sql
-- 교육포인트 「자격증 발급비」 사용 신청에 자격증 고르기 (2026-12-10 사용자
--  「자격증 발급비 신청하면 그 자격증 고르게, 신청하면 오피스 민간자격증 → 학점연계신청에 나오게, 학점은행제 신청처럼 동일하게」).
--  - point_use_requests.cert_name: 회원이 고른 한직훈 자격증 이름(자격증 발급비만, 학점은행제는 null).
--    고를 수 있는 목록은 src/lib/points/cert-list.ts(서버 액션이 목록에 있는 이름만 받는다). DB 는 모양(있음 · 60자)만 본다.
--  - request_point_use 에 p_cert_name(기본 null)을 더한다. 예전 5개 인자 함수는 지운다 — 이 마이그레이션 뒤 아직 배포 전인
--    예전 코드가 5개 인자로 불러도 기본값으로 이 함수에 닿고, 자격증 신청도 이름 없이 그대로 들어간다(먼저 적용해도 안전).
--  - 관리자 상담 줄 · 장부 메모에 "자격증 발급비(심리상담사)" 처럼 자격증 이름을 함께 남긴다.
-- 다시 실행해도 안전하다(if not exists · drop ... if exists · create or replace).

alter table public.point_use_requests add column if not exists cert_name text;
alter table public.point_use_requests drop constraint if exists point_use_requests_cert_name_check;
alter table public.point_use_requests add constraint point_use_requests_cert_name_check
  check (cert_name is null or char_length(cert_name) between 1 and 60);

drop function if exists public.request_point_use(uuid, text, integer, text, text);

create or replace function public.request_point_use(
  p_user uuid,
  p_place text,
  p_amount integer,
  p_name text,
  p_consent_version text,
  p_cert_name text default null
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
  v_cert text := nullif(btrim(regexp_replace(coalesce(p_cert_name, ''), '\s+', ' ', 'g')), '');
  v_what text;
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
  -- 자격증 발급비의 자격증 이름(오피스 학점연계 신청의 「신청 자격증」). 꼭 고르게 하는 건 서버 액션이 한다(목록에 있는 이름만) —
  -- DB 는 이름이 없어도 받아 둔다: 이 마이그레이션을 먼저 적용해도 아직 배포 전인 예전 코드(이름 없이 부름)의 자격증 신청이 막히지 않게.
  -- 이름이 없는 자격증 신청은 오피스로 보내지 않는다(forwardToOffice "자격증 이름 없음") — 관리자 상담 줄로 처리한다. 학점은행제는 받지 않는다
  if p_place = 'cert' then
    if char_length(coalesce(v_cert, '')) > 60 then
      raise exception using errcode = 'P0001', message = 'point_use_cert_required';
    end if;
  else
    v_cert := null;
  end if;
  v_what := v_label || coalesce('(' || v_cert || ')', '');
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
  values (p_user, -p_amount, 'use_request', v_id::text, 0, null, v_what || ' · ' || v_org);

  -- 바로취업 관리자 상담 신청에 한 줄(유입 "바로취업_포인트"는 내용 머리로 표시). 횟수 제한 · 덧붙이기(submit_consultation_request)는 쓰지 않는다
  -- — 포인트 신청은 위 잠금 · "이미 신청 중" 검사로 이미 막혀 있고, 다른 상담 글 뒤에 덧붙으면 관리자가 놓친다.
  v_topic := '[바로취업_포인트] ' || v_what || ' · ' || to_char(p_amount, 'FM999,999,999') || 'P 사용 신청 (' || v_org || ')'
    || E'\n상담 뒤 관리자 > 포인트 관리 > 사용 신청에서 "사용 처리" 또는 "취소"를 눌러 주세요. 신청 번호 ' || v_id::text;
  insert into public.consultation_requests (user_id, name, phone, channel, topic)
  values (p_user, v_name, v_phone, 'phone', v_topic)
  returning id into v_consult;

  insert into public.point_use_requests (id, user_id, place, amount, status, consultation_request_id, consent_at, consent_version, allocations, cert_name)
  values (v_id, p_user, p_place, p_amount, 'requested', v_consult, now(), v_version, v_alloc, v_cert);

  return v_id;
end;
$$;

revoke all on function public.request_point_use(uuid, text, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.request_point_use(uuid, text, integer, text, text, text) to service_role;
