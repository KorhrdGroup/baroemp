-- 0081_admin_member_journey_rpc.sql
-- 관리자 > 시각화 > 회원 여정. 회원(USER)마다 한 줄: 진단 · 이력서 · 지원 · 상담 여부, 앱 기기, 최근 화면 기록 출처, 로그인 이메일.
-- 앱에서 회원 id 를 주소에 실어 보내면 회원이 수백 명만 돼도 주소 길이 · 1000줄 한도에 걸려 숫자가 조용히 틀어진다 — DB 에서 한 번에 묶는다.
-- 서버(service role)만 부른다. 다시 실행해도 안전하게.

create or replace function public.admin_member_journey()
returns table (
  id uuid,
  name text,
  created_at timestamptz,
  last_active_at timestamptz,
  email text,
  assessed boolean,
  has_resume boolean,
  applied boolean,
  consulted boolean,
  push_platform text,
  last_source text
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    p.id,
    p.name,
    p.created_at,
    p.last_active_at,
    u.email::text,
    exists (
      select 1 from public.assessment_results r
      where r.user_id = p.id and (r.engine_version is null or r.engine_version <> 'CAREER_ASSESSMENT_AI_V1')
    ),
    exists (select 1 from public.resumes x where x.user_id = p.id),
    exists (select 1 from public.job_applications x where x.user_id = p.id),
    exists (select 1 from public.consultations x where x.user_id = p.id),
    (select t.platform from public.push_tokens t where t.user_id = p.id order by t.last_seen_at desc nulls last limit 1),
    (select e.source from public.ui_events e where e.user_id = p.id order by e.occurred_at desc limit 1)
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.role = 'USER'
  order by p.created_at desc, p.id;
$$;

revoke all on function public.admin_member_journey() from public, anon, authenticated;
grant execute on function public.admin_member_journey() to service_role;
