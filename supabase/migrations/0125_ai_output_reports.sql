-- AI 결과 신고(12/11 스토어 검수: 구글 플레이 "AI 생성 콘텐츠" 정책 — 앱 안에서 바로 불쾌한 AI 결과를 신고할 수 있어야 한다).
-- 이력서 · 자기소개서 화면의 AI 결과 아래 "AI 결과 신고"로 들어온다. 서버(service role)만 읽고 쓴다.
create table if not exists public.ai_output_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references public.profiles (id) on delete set null,
  -- 어느 AI 기능의 결과인지(resume_review · resume_summary · resume_rewrite · cover_letter_draft · cover_letter_review)
  feature text not null check (feature in ('resume_review', 'resume_summary', 'resume_rewrite', 'cover_letter_draft', 'cover_letter_review')),
  reason text not null check (reason in ('offensive', 'false', 'personal_info', 'other')),
  detail text,
  -- 신고한 AI 결과 글(앞 2,000자). 운영자가 무엇이 문제였는지 보고 거르기에 쓴다. 회원 탈퇴 시 지운다(아래 트리거)
  output_excerpt text,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references public.profiles (id) on delete set null
);

create index if not exists ai_output_reports_created_idx on public.ai_output_reports (created_at desc);

alter table public.ai_output_reports enable row level security;
revoke all on public.ai_output_reports from anon, authenticated;

-- 탈퇴하면 그 회원이 신고하며 남긴 글(사유 설명 · AI 결과 글)을 지운다. 신고가 있었다는 줄(기능 · 사유 · 시각)만 통계로 남긴다.
create or replace function public.ai_output_reports_on_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ai_output_reports
     set detail = null, output_excerpt = null
   where reporter_user_id = old.id;
  return old;
end;
$$;

drop trigger if exists ai_output_reports_profile_delete on public.profiles;
create trigger ai_output_reports_profile_delete
  before delete on public.profiles
  for each row execute function public.ai_output_reports_on_profile_delete();
