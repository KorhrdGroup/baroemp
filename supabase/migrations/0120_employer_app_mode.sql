-- 0120_employer_app_mode.sql (다시 실행해도 안전) — 12/10 앱 사장님 모드 · 애플 1.2(사용자 게시물) 보강
-- 설계: docs/superpowers/specs/2026-12-10-employer-app-mode-mapping.md 2장 · 4장
--
-- 1) employer_businesses: 업체 정보(공고 미리 채움) · 알림 설정 · 사장님 이용 규칙 동의(rules_agreed_at · rules_version)
-- 2) jobs: 마감 3일 전 알림 기록(deadline_reminded_at), 게시 전 거르기에 걸린 말(moderation_flags),
--    관리자가 승인한 걸린 말(moderation_approved_flags — 다시 고쳐도 이 안의 말이면 확인 대기로 되돌리지 않음),
--    숨김 사유에 'pending_review'(확인 대기 — 관리자 승인 뒤 게시) 추가
-- 3) direct_applications: 지원 결과 푸시 중복 방지(applicant_notified_status)
-- 4) user_blocked_businesses: 구직자가 "이 사장님 공고 안 보기"로 차단한 사업자. 서버(서비스 키)로만 읽고 쓴다.
--
-- 기존 jobs_hidden_reason_check(0114) 실제 정의(12/10 운영 확인, NOT VALID):
--   CHECK (hidden_reason IS NULL OR hidden_reason = ANY (ARRAY['reports','admin','business_blocked','owner_withdrawn']))
-- 여기에 'pending_review' 만 더해 다시 만든다(NOT VALID 로 기존 행 전체 검사 없이 바로 끝남).
--
-- 순서: 이 파일을 먼저 적용하고 코드를 배포한다(코드가 새 칸을 읽고 쓴다). 수집 크론 시간은 피해서 적용.
-- 탈퇴: user_blocked_businesses 는 cascade 로 함께 지워진다. 사장님 탈퇴 트리거(0114)는 그대로.

set local lock_timeout = '5s';

alter table public.employer_businesses
  add column if not exists shop_address text,
  add column if not exists shop_sido text,
  add column if not exists shop_sigungu text,
  add column if not exists shop_phone text,
  add column if not exists default_contact_name text,
  add column if not exists notify_new_applicant boolean not null default true,
  add column if not exists notify_deadline boolean not null default true,
  add column if not exists rules_agreed_at timestamptz,
  add column if not exists rules_version text;

alter table public.jobs
  add column if not exists deadline_reminded_at timestamptz,
  add column if not exists moderation_flags text[],
  add column if not exists moderation_approved_flags text[];
alter table public.jobs drop constraint if exists jobs_hidden_reason_check;
alter table public.jobs add constraint jobs_hidden_reason_check
  check (hidden_reason is null or hidden_reason in ('reports','admin','business_blocked','owner_withdrawn','pending_review')) not valid;

alter table public.direct_applications
  add column if not exists applicant_notified_status text;

create table if not exists public.user_blocked_businesses (
  user_id uuid not null references public.profiles (id) on delete cascade,
  business_id uuid not null references public.employer_businesses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, business_id)
);
alter table public.user_blocked_businesses enable row level security;
revoke all on public.user_blocked_businesses from anon, authenticated;

comment on column public.employer_businesses.rules_agreed_at is '사장님 이용 규칙 동의 시각. null 이면 공고 저장 전에 동의를 받는다.';
comment on column public.jobs.moderation_flags is '게시 전 거르기에서 확인 대기로 걸린 말(관리자 확인용).';
comment on column public.jobs.moderation_approved_flags is '관리자가 확인 대기를 승인할 때의 걸린 말. 사장님이 다시 고쳐도 새로 걸린 말이 이 안에 있으면 숨기지 않는다.';
comment on table public.user_blocked_businesses is '구직자가 공고를 안 보기로 한 사업자(서버 전용, RLS 정책 없음).';

-- 롤백(새 칸 · 표만 지운다. 확인 대기 공고가 있으면 먼저 hidden_reason 을 'admin' 등으로 바꾼 뒤):
--   drop table if exists public.user_blocked_businesses;
--   alter table public.direct_applications drop column if exists applicant_notified_status;
--   alter table public.jobs drop constraint if exists jobs_hidden_reason_check;
--   alter table public.jobs add constraint jobs_hidden_reason_check
--     check (hidden_reason is null or hidden_reason in ('reports','admin','business_blocked','owner_withdrawn')) not valid;
--   alter table public.jobs drop column if exists deadline_reminded_at, drop column if exists moderation_flags,
--     drop column if exists moderation_approved_flags;
--   alter table public.employer_businesses drop column if exists shop_address, drop column if exists shop_sido,
--     drop column if exists shop_sigungu, drop column if exists shop_phone, drop column if exists default_contact_name,
--     drop column if exists notify_new_applicant, drop column if exists notify_deadline,
--     drop column if exists rules_agreed_at, drop column if exists rules_version;
