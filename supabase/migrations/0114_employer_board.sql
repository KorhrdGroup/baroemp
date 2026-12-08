-- 0114: 사장님 보드(웹 1차). 설계: docs/superpowers/specs/2026-12-08-employer-board-design.md
-- 사장님 글은 jobs 에 source='direct', external_source='employer_board' 로 넣는다.
-- 수집기의 deactivateStale 은 external_source 가 같은 공고만 건드리므로 사장님 글은 영향이 없다.
-- 새 표는 서버(service_role)만 쓴다. 다시 실행해도 안전하게 썼다.
-- 운영 jobs(약 6만 건)를 잠그므로 잠금을 5초 안에 못 잡으면 실패하고 되돌린다(다시 돌리면 된다).
-- 공고 수집 크론(한국 03~08시)을 피해 적용한다.

set local lock_timeout = '5s';

-- user_id 는 탈퇴 때 비워질 수 있다: 차단된 사업자 행은 탈퇴 뒤에도 남겨 같은 번호로 다시 등록하지 못하게 한다
-- (차단 안 된 행은 아래 탈퇴 트리거가 지운다).
create table if not exists public.employer_businesses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles (id) on delete set null,
  business_number text not null unique check (business_number ~ '^[0-9]{10}$'),
  business_name text not null,
  representative_name text not null,
  nts_status_code text,
  nts_tax_type text,
  verified_at timestamptz not null,
  blocked_at timestamptz,
  blocked_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_employer_businesses_updated_at on public.employer_businesses;
create trigger trg_employer_businesses_updated_at
  before update on public.employer_businesses
  for each row execute function public.set_updated_at();

alter table public.employer_businesses enable row level security;
revoke all on public.employer_businesses from anon, authenticated;

alter table public.jobs add column if not exists owner_user_id uuid;
alter table public.jobs add column if not exists employer_business_id uuid;
alter table public.jobs add column if not exists contact_name text;
alter table public.jobs add column if not exists hidden_reason text;
alter table public.jobs add column if not exists last_applicant_notified_at timestamptz;

-- 새 칸은 모두 비어 있으므로 not valid 로 붙여 6만 건 전체 검사를 건너뛴다(새로 쓰는 행은 검사된다).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jobs_owner_user_id_fkey') then
    alter table public.jobs add constraint jobs_owner_user_id_fkey
      foreign key (owner_user_id) references public.profiles (id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_employer_business_id_fkey') then
    alter table public.jobs add constraint jobs_employer_business_id_fkey
      foreign key (employer_business_id) references public.employer_businesses (id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jobs_hidden_reason_check') then
    alter table public.jobs add constraint jobs_hidden_reason_check
      check (hidden_reason is null or hidden_reason in ('reports', 'admin', 'business_blocked', 'owner_withdrawn')) not valid;
  end if;
end $$;

create index if not exists jobs_owner_user_idx on public.jobs (owner_user_id, created_at desc) where owner_user_id is not null;
create index if not exists jobs_employer_board_idx on public.jobs (created_at desc) where external_source = 'employer_board';
create index if not exists jobs_employer_business_idx on public.jobs (employer_business_id) where employer_business_id is not null;

create table if not exists public.direct_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  applicant_user_id uuid not null references public.profiles (id) on delete cascade,
  resume_id uuid references public.resumes (id) on delete set null,
  resume_snapshot jsonb,
  consented_at timestamptz not null,
  consent_text_version text not null,
  status text not null default 'submitted'
    check (status in ('submitted', 'viewed', 'contacted', 'hired', 'rejected', 'cancelled')),
  employer_viewed_at timestamptz,
  status_changed_at timestamptz not null default now(),
  snapshot_purge_after timestamptz not null,
  snapshot_purged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, applicant_user_id)
);

create index if not exists direct_applications_job_idx on public.direct_applications (job_id, created_at desc);
create index if not exists direct_applications_applicant_idx on public.direct_applications (applicant_user_id, created_at desc);
create index if not exists direct_applications_purge_idx on public.direct_applications (snapshot_purge_after) where snapshot_purged_at is null;

drop trigger if exists trg_direct_applications_updated_at on public.direct_applications;
create trigger trg_direct_applications_updated_at
  before update on public.direct_applications
  for each row execute function public.set_updated_at();

alter table public.direct_applications enable row level security;
revoke all on public.direct_applications from anon, authenticated;

create table if not exists public.job_reports (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  reporter_user_id uuid references public.profiles (id) on delete set null,
  reason text not null check (reason in ('personal_info', 'money', 'mismatch', 'other')),
  detail text,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references public.profiles (id) on delete set null,
  unique (job_id, reporter_user_id)
);

create index if not exists job_reports_job_idx on public.job_reports (job_id);

alter table public.job_reports enable row level security;
revoke all on public.job_reports from anon, authenticated;

-- 사장님 탈퇴 정리를 DB 에서 보장한다(앱 코드가 실패해도 빠지지 않게).
-- auth.users 삭제 → profiles cascade 삭제 직전에 돈다.
--  1) 그 회원이 올린 공고를 내린다(owner_withdrawn).
--  2) 그 공고에 온 이력서 사본을 바로 지운다(받을 사람이 없어졌으므로).
--  3) 차단 안 된 사업자 행은 지운다. 차단된 행은 user_id 만 비워(FK set null) 같은 번호 재등록을 막는다.
create or replace function public.employer_board_on_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.direct_applications
     set resume_snapshot = null, snapshot_purged_at = now()
   where snapshot_purged_at is null
     and job_id in (select id from public.jobs where owner_user_id = old.id);
  update public.jobs
     set is_active = false,
         hidden_reason = coalesce(hidden_reason, 'owner_withdrawn'),
         closed_at = coalesce(closed_at, now())
   where owner_user_id = old.id;
  delete from public.employer_businesses where user_id = old.id and blocked_at is null;
  return old;
end;
$$;

revoke all on function public.employer_board_on_profile_delete() from public, anon, authenticated;

drop trigger if exists trg_profiles_employer_board_cleanup on public.profiles;
create trigger trg_profiles_employer_board_cleanup
  before delete on public.profiles
  for each row execute function public.employer_board_on_profile_delete();
