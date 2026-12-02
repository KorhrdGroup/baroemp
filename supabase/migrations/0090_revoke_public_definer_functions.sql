-- 0090_revoke_public_definer_functions.sql (보안, 다시 실행해도 안전)
-- Supabase 보안 점검: SECURITY DEFINER 함수가 로그인 없이(anon) · 일반 회원(authenticated)으로 /rest/v1/rpc 에서 호출됐다.
--  - admin_* 통계 13개: 누구나 회원 수 · 가입 추이 · 진단 통계를 볼 수 있었다.
--  - link_anonymous_career_data: 비회원 진단 기록을 아무 계정으로나 옮길 수 있었다.
--  - sync_jobs_* · handle_new_auth_user: 트리거 함수인데 직접 호출이 열려 있었다.
--  - list_job_sigungu: 서버(관리자 키)만 부른다.
-- 우리 코드는 모두 서버의 service_role 로만 부른다(src/services/*). 트리거는 실행할 때 EXECUTE 권한을 다시 보지 않는다.
-- is_admin · is_staff 는 RLS 정책 115곳에서 쓰여 그대로 둔다(관리자 여부 true/false 만 돌려준다).

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_assessment_duration(timestamp with time zone)',
    'public.admin_assessment_progress(timestamp with time zone)',
    'public.admin_assessment_question_dropoff(timestamp with time zone)',
    'public.admin_assessment_recommendations(timestamp with time zone)',
    'public.admin_daily_signups(timestamp with time zone)',
    'public.admin_event_actor_split(timestamp with time zone)',
    'public.admin_event_daily_counts(timestamp with time zone)',
    'public.admin_job_interest(timestamp with time zone)',
    'public.admin_member_composition()',
    'public.admin_resume_stats(timestamp with time zone)',
    'public.admin_support_answer_breakdown(timestamp with time zone,text)',
    'public.admin_support_progress(timestamp with time zone)',
    'public.admin_support_region_counts(timestamp with time zone)',
    'public.link_anonymous_career_data(text,uuid)',
    'public.list_job_sigungu(text)',
    'public.sync_jobs_keyword()',
    'public.sync_jobs_search()',
    'public.handle_new_auth_user()'
  ]
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 가입 트리거(auth.users)는 Supabase Auth 가 돌린다. 혹시 몰라 명시적으로 허용해 둔다.
grant execute on function public.handle_new_auth_user() to supabase_auth_admin;

-- 트리거 함수 search_path 고정(점검 경고).
alter function public.set_updated_at() set search_path = public;
alter function public.set_resumes_updated_at() set search_path = public;
