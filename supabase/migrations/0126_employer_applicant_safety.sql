-- 사장님이 지원자를 신고 · 차단(12/11 스토어 검수: 애플 1.2 · 구글 플레이 UGC — 1:1 로 오가는 양쪽 모두 신고 · 차단이 있어야 한다).
-- 구직자 → 사장님 쪽(job_reports 0114, user_blocked_businesses 0120)과 짝이다. 두 표 모두 서버(service role)만 읽고 쓴다.
--
-- 1) applicant_reports: 사장님이 지원자 칸에서 보낸 신고. 운영자가 24시간 안에 확인한다(사장님 이용 규칙과 같은 약속).
-- 2) employer_blocked_applicants: 사장님이 차단한 지원자. 차단하면
--    - 그 사람이 이 사업자 공고에 넣은 지원은 취소 상태로 바꾸고 이력서 사본을 바로 지운다(코드에서, 사장님 목록에서 사라짐)
--    - 이 사업자 공고에 다시 지원할 수 없다(코드에서 "마감됐거나 볼 수 없는 공고"로 막는다 — 차단 사실은 알리지 않는다)
--    - 사장님은 더보기 › 차단한 지원자에서 풀 수 있다. 차단 목록에 보일 이름만 따로 적어 둔다(applicant_name).
-- 탈퇴: 지원자 · 사장님 어느 쪽이 탈퇴해도 차단 줄은 cascade 로 지워진다. 신고 줄은 남기되(운영 기록) 사람 칸은 비운다(set null).

set local lock_timeout = '5s';

create table if not exists public.applicant_reports (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.direct_applications (id) on delete set null,
  business_id uuid references public.employer_businesses (id) on delete set null,
  reporter_user_id uuid references public.profiles (id) on delete set null,
  applicant_user_id uuid references public.profiles (id) on delete set null,
  reason text not null check (reason in ('fake', 'abuse', 'spam', 'other')),
  detail text,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references public.profiles (id) on delete set null
);
create index if not exists applicant_reports_created_idx on public.applicant_reports (created_at desc);
create unique index if not exists applicant_reports_once_idx on public.applicant_reports (application_id, reporter_user_id);
alter table public.applicant_reports enable row level security;
revoke all on public.applicant_reports from anon, authenticated;

create table if not exists public.employer_blocked_applicants (
  business_id uuid not null references public.employer_businesses (id) on delete cascade,
  applicant_user_id uuid not null references public.profiles (id) on delete cascade,
  applicant_name text,
  created_at timestamptz not null default now(),
  primary key (business_id, applicant_user_id)
);
alter table public.employer_blocked_applicants enable row level security;
revoke all on public.employer_blocked_applicants from anon, authenticated;

comment on table public.applicant_reports is '사장님이 지원자를 신고한 기록(서버 전용, RLS 정책 없음).';
comment on table public.employer_blocked_applicants is '사장님(사업자)이 차단한 지원자. 이 사업자 공고에 다시 지원할 수 없다(서버 전용).';

-- 롤백: drop table public.employer_blocked_applicants; drop table public.applicant_reports;
