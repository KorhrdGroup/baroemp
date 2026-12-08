-- 회원이 자기 권한(role) · 연락처 등을 직접 바꾸지 못하게 막는다(2026-12-04 리뷰에서 발견).
--
-- 문제: profiles_update_own 정책이 "본인 줄"이면 모든 열을 고칠 수 있게 하고, authenticated 에 role 열 UPDATE 권한도 있다.
--       로그인한 회원이 공개 키 + 자기 로그인 토큰으로 자기 role 을 ADMIN 으로 바꾸면 is_admin() 이 참이 되어
--       관리자 화면 · 데이터를 다 볼 수 있었다. 같은 방법으로 is_test 를 켜서 영업 리드에서 스스로 빠질 수도 있었다.
--       (12-04 확인: 그런 흔적은 없음 — 직원 계정은 기존 SUPER_ADMIN 2개뿐)
--
--       같은 길로 phone · email · created_at · 동의 시각도 문자 인증 없이 바꿀 수 있었다
--       (남의 번호를 자기 줄에 넣어 휴대폰 로그인 · 아이디 찾기를 방해, 가입 추이 통계 왜곡).
--
-- 해결: 회원 본인 요청(authenticated / anon)으로 고칠 수 있는 열을 "허용 목록"으로 묶는다.
--       - 허용: last_active_at(로그인할 때 회원 세션으로 고친다) 과 updated_at(트리거가 채움)뿐.
--         나머지 열(role · is_test · 이름 · 연락처 · 이메일 · 동의 · 가입일 …)이 바뀌면 거절한다.
--         앱의 다른 수정(마이페이지 · 온보딩 · 동의 · 관리자 표시)은 모두 서버 키로 하므로 영향 없다.
--       - 회원 본인이 처음 만드는 줄(INSERT)은 role = USER, is_test = false 로 고정.
--         (실제 가입은 auth 트리거 handle_new_auth_user — 함수 주인 권한 — 가 만들어 통과한다.)
--       - 서버(service_role) · DB 관리자 · 관리자 본인 요청(is_admin)은 그대로 통과.
-- 주의: 회원이 부를 수 있는 SECURITY DEFINER 함수가 profiles 를 고치면 current_user 가 함수 주인이라
--       이 트리거를 통과한다. 그런 함수를 새로 만들 때는 함수 안에서 직접 열을 제한할 것.
-- 0104(is_test 열) 다음에 적용한다. 다시 실행해도 안전하다.

create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
-- security invoker(기본값): current_user 가 요청한 쪽(authenticated 등)으로 보여야 한다.
set search_path to 'public'
as $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if public.is_admin(auth.uid()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.role := 'USER';
    new.is_test := false;
    new.is_test_changed_at := null;
    new.is_test_changed_by := null;
    return new;
  end if;
  -- 마지막 활동 시각을 미래로 넣으면 이후 갱신(0103, "더 늦을 때만")이 멈춘다 → 지금보다 늦은 값은 지금으로.
  if new.last_active_at > now() then
    new.last_active_at := now();
  end if;
  if (to_jsonb(new) - '{last_active_at,updated_at}'::text[])
     is distinct from (to_jsonb(old) - '{last_active_at,updated_at}'::text[]) then
    raise exception '회원 정보는 이 경로로 바꿀 수 없습니다.' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- 같은 표의 트리거는 이름 순서로 돈다 → 맨 마지막(z)에 돌게 해서, 앞의 트리거(@baro.local 자동 테스트 표시 등)가
-- 회원 본인 요청으로 is_test 를 켜는 것까지 막는다.
drop trigger if exists trg_profiles_guard_privileged on public.profiles;
drop trigger if exists trg_profiles_zz_guard_privileged on public.profiles;
create trigger trg_profiles_zz_guard_privileged
  before insert or update on public.profiles
  for each row execute function public.guard_profile_privileged_columns();
