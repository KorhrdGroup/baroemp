-- 0131_kakao_notices.sql
-- 승인된 알림톡 연결(2026-12-17): 공고 마감 알림(UP_0022) · 지원 현황 확인(UP_0032) · 교육포인트 소멸 예정(UP_0017).
--  1) job_notice_requests: 회원이 공고에서 직접 신청한 알림. 카카오 승인 조건이 "신청한 경우에만, 신청 1건에 1번"이라
--     신청 한 줄에 sent_at 을 한 번만 찍는다. kind: deadline(마감 전) · progress(지원 일주일 뒤).
--  2) point_expiry_notices: 포인트 소멸 안내를 회원마다 30일에 한 번만 보내기 위한 기록.
-- 서비스 키로만 읽고 쓴다(RLS 켜고 정책 없음). 재실행 안전. 예전 코드는 이 표를 쓰지 않아 배포 전에 먼저 적용해도 된다.

create table if not exists public.job_notice_requests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  kind text not null check (kind in ('deadline', 'progress')),
  requested_at timestamptz not null default now(),
  -- 보내기 직전에 찍는다(두 번 보내지 않게). 확실히 실패했을 때만 비운다.
  sent_at timestamptz,
  attempts integer not null default 0,
  primary key (user_id, job_id, kind)
);
create index if not exists job_notice_requests_pending_idx on public.job_notice_requests (kind, requested_at) where sent_at is null;
create index if not exists job_notice_requests_job_idx on public.job_notice_requests (job_id);
alter table public.job_notice_requests enable row level security;
comment on table public.job_notice_requests is '회원이 공고에서 직접 신청한 카카오톡 알림(마감 전 · 지원 일주일 뒤). 신청 1건에 1번만 보낸다.';

create table if not exists public.point_expiry_notices (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_sent_at timestamptz
);
alter table public.point_expiry_notices enable row level security;
comment on table public.point_expiry_notices is '교육포인트 소멸 예정 알림톡을 마지막으로 보낸 시각(회원마다 30일에 한 번).';

revoke all on public.job_notice_requests, public.point_expiry_notices from anon, authenticated;
grant select, insert, update, delete on public.job_notice_requests, public.point_expiry_notices to service_role;

-- 롤백: drop table if exists public.job_notice_requests; drop table if exists public.point_expiry_notices;
