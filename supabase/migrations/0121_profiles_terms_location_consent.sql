-- 0121_profiles_terms_location_consent.sql (다시 실행해도 안전) — 12/10 필수 동의 화면 · 위치기반서비스 동의
--
-- 1) 이용약관 동의: terms_agreed_at(동의 시각) · terms_version(동의한 약관 판, 예 '2026-12-17')
--    값이 없는 로그인 회원(기존 회원 포함)은 사이트 화면을 열 때 /consent(필수 동의 화면)를 먼저 거친다.
-- 2) 개인정보 수집·이용 동의: privacy_agreed_at — 회원이 화면에서 실제로 체크한 시각.
--    기존 privacy_consent_at 은 손대지 않는다(소셜 가입 때 가입 시각으로 넣던 값 · 이메일 가입 값 그대로, 의미 유지).
-- 3) 위치기반서비스 이용약관 동의: location_consent_at — 값이 있으면 동의, null 이면 미동의 · 철회.
--    "내 주변 공고" · 지도 "내 위치"를 처음 쓸 때 묻는다(비회원은 기기 localStorage 에만 둔다).
--
-- 쓰기는 서버(서비스 키)로만 된다. 로그인 회원이 공개 키 + 자기 토큰으로 profiles 를 고치는 길은
-- 0106 의 trg_profiles_zz_guard_privileged 트리거가 막는다(허용 열은 last_active_at · updated_at 뿐 — 새 열도 자동으로 막힌다).
-- 읽기는 기존 profiles 정책(본인 행) 그대로라 따로 권한 · 정책을 더하지 않는다.
--
-- 순서: 이 파일을 먼저 적용하고 코드를 배포한다. 코드는 칸이 없으면(42703) 동의 화면으로 보내지 않고 넘어가지만,
-- 그 상태에서는 동의 저장이 실패한다.
--
-- 롤백(코드를 먼저 되돌린 뒤):
--   alter table public.profiles
--     drop column if exists terms_agreed_at,
--     drop column if exists terms_version,
--     drop column if exists privacy_agreed_at,
--     drop column if exists location_consent_at;

set local lock_timeout = '5s';

alter table public.profiles
  add column if not exists terms_agreed_at timestamptz,
  add column if not exists terms_version text,
  add column if not exists privacy_agreed_at timestamptz,
  add column if not exists location_consent_at timestamptz;

comment on column public.profiles.terms_agreed_at is
  '이용약관 동의 시각(동의 화면 · 이메일 가입). null = 아직 동의 안 함 → /consent 로 보낸다.';
comment on column public.profiles.terms_version is
  '동의한 이용약관 판(약관 부칙 최신 시행일, 예 2026-12-17).';
comment on column public.profiles.privacy_agreed_at is
  '개인정보 수집·이용 동의를 화면에서 실제로 체크한 시각. 기존 privacy_consent_at(가입 시각)과 별개.';
comment on column public.profiles.location_consent_at is
  '위치기반서비스 이용약관 동의 시각. null = 미동의 또는 철회.';
