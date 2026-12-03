-- 0092_sms_send_limits.sql (다시 실행해도 안전)
-- 인증 문자 발송 제한 보강. 예전에는 "같은 번호 1시간 5건"만 있어서,
-- 번호를 바꿔 가며 보내면 한 곳에서 문자를 끝없이 보낼 수 있었다(문자 비용 · 남의 번호로 문자 폭탄).
-- 이제 발송 기록을 남기면서 한 번에 확인한다:
--  - 같은 번호: 1시간 5건 · 하루 10건
--  - 같은 곳(IP, 원문 대신 HMAC): 1시간 30건 · 하루 100건
--    학원 · 고용센터 강의실처럼 한 와이파이로 여럿이 가입하는 경우를 막지 않도록 넉넉히 잡는다.
--    포인트 인증(로그인 회원, 회원별 하루 5회 제한이 따로 있음)은 IP 집계에서 뺀다.
--  - 전체: 목적별(가입 · 아이디 찾기 · 비밀번호 찾기 · 포인트)로 하루 p_daily_cap 건.
--    넘으면 그 목적의 발송만 멈춘다(대량 공격 비상 차단). 목적별로 나눠서, 누가 가입 한도를 일부러 채워도
--    기존 회원의 아이디 · 비밀번호 찾기는 살아 있게 한다.

alter table public.phone_verifications add column if not exists ip_hash text;

create index if not exists idx_phone_verifications_ip
  on public.phone_verifications (ip_hash, created_at desc) where ip_hash is not null;
drop index if exists public.idx_phone_verifications_created;
create index if not exists idx_phone_verifications_purpose_created
  on public.phone_verifications (purpose, created_at desc);

/*
  인증번호 발급 기록을 만든다(문자는 이 함수가 'ok' 를 돌려준 뒤에 서버가 보낸다).
  돌려주는 값: result = 'ok' | 'phone_hour' | 'phone_day' | 'ip_hour' | 'ip_day' | 'global', out_id = 새 기록 id('ok' 일 때만)
  여러 요청이 동시에 와도 세기가 어긋나지 않게 잠근 채로 확인하고 저장한다.
*/
create or replace function public.create_phone_verification(
  p_phone text,
  p_purpose text,
  p_code_hash text,
  p_expires_at timestamptz,
  p_ip_hash text,
  p_daily_cap integer,
  out result text,
  out out_id uuid
)
language plpgsql security definer set search_path = public
as $$
declare
  v_cnt integer;
begin
  perform pg_advisory_xact_lock(hashtext('phone_verifications_send'));

  select count(*) into v_cnt from public.phone_verifications
    where phone = p_phone and created_at > now() - interval '1 hour';
  if v_cnt >= 5 then result := 'phone_hour'; return; end if;

  select count(*) into v_cnt from public.phone_verifications
    where phone = p_phone and created_at > now() - interval '24 hours';
  if v_cnt >= 10 then result := 'phone_day'; return; end if;

  if p_ip_hash is not null and p_purpose <> 'points' then
    select count(*) into v_cnt from public.phone_verifications
      where ip_hash = p_ip_hash and purpose <> 'points' and created_at > now() - interval '1 hour';
    if v_cnt >= 30 then result := 'ip_hour'; return; end if;

    select count(*) into v_cnt from public.phone_verifications
      where ip_hash = p_ip_hash and purpose <> 'points' and created_at > now() - interval '24 hours';
    if v_cnt >= 100 then result := 'ip_day'; return; end if;
  end if;

  if p_daily_cap is not null and p_daily_cap > 0 then
    select count(*) into v_cnt from public.phone_verifications
      where purpose = p_purpose and created_at > now() - interval '24 hours';
    if v_cnt >= p_daily_cap then result := 'global'; return; end if;
  end if;

  insert into public.phone_verifications (phone, purpose, code_hash, expires_at, attempt_count, ip_hash)
  values (p_phone, p_purpose, p_code_hash, p_expires_at, 0, p_ip_hash)
  returning id into out_id;
  result := 'ok';
end;
$$;

revoke all on function public.create_phone_verification(text, text, text, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.create_phone_verification(text, text, text, timestamptz, text, integer) to service_role;
