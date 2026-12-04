-- 회원 여정의 "마지막 활동"을 실제 활동 기록에서 계산한다.
-- profiles.last_active_at 은 이메일 로그인 때만 채워져(소셜 로그인 · 로그인 유지 중 사용은 빠짐) 거의 비어 있었다.
-- 그래서 활동 기록(activity_events) · 화면 기록(ui_events)의 가장 최근 시각과 견줘 가장 늦은 값을 쓴다(greatest 는 null 을 건너뜀).
-- 반환 모양은 0093 과 같아 다시 실행해도 안전하다.
create or replace function public.admin_member_journey()
returns table(id uuid, name text, created_at timestamptz, last_active_at timestamptz, email text,
  assessed boolean, has_resume boolean, applied boolean, consulted boolean, push_platform text, last_source text)
language sql
stable security definer
set search_path to 'public', 'auth'
as $function$
  select p.id, p.name, p.created_at,
    greatest(
      p.last_active_at,
      (select max(a.occurred_at) from public.activity_events a where a.user_id = p.id and a.occurred_at <= now()),
      (select max(e.occurred_at) from public.ui_events e where e.user_id = p.id and e.occurred_at <= now())
    ),
    u.email::text,
    exists (select 1 from public.assessment_results r where r.user_id = p.id and (r.engine_version is null or r.engine_version <> 'CAREER_ASSESSMENT_AI_V1')),
    exists (select 1 from public.resumes x where x.user_id = p.id),
    exists (select 1 from public.job_applications x where x.user_id = p.id),
    exists (select 1 from public.consultation_requests x where x.user_id = p.id and x.status <> 'spam'),
    (select t.platform from public.push_tokens t where t.user_id = p.id order by t.last_seen_at desc nulls last limit 1),
    (select e.source from public.ui_events e where e.user_id = p.id order by e.occurred_at desc limit 1)
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.role = 'USER'
  order by p.created_at desc, p.id;
$function$;

revoke all on function public.admin_member_journey() from public, anon, authenticated;
grant execute on function public.admin_member_journey() to service_role;
