-- 0093_consulted_from_requests.sql (다시 실행해도 안전)
-- 회원 여정 · 업셀 분류의 "상담함" 여부를 새 상담 신청 표(consultation_requests, 0091)로 센다.
-- 예전에는 쓰지 않는 consultations 표(운영 0건)를 세서 늘 false 였다.
-- 장난 · 스팸으로 표시한 신청은 빼고 센다. 함수 본문의 나머지는 0081 · 0088 그대로.

create or replace function public.admin_member_journey()
returns table(id uuid, name text, created_at timestamptz, last_active_at timestamptz, email text,
  assessed boolean, has_resume boolean, applied boolean, consulted boolean, push_platform text, last_source text)
language sql
stable security definer
set search_path to 'public', 'auth'
as $function$
  select p.id, p.name, p.created_at, p.last_active_at, u.email::text,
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

create or replace function public.admin_upsell_members()
returns table(id uuid, name text, created_at timestamptz, last_active_at timestamptz, training_intent text,
  education_willingness boolean, desired_start_timing text, assessed_at timestamptz, top_occupation text, top_score integer,
  required_qualifications jsonb, held_qualifications jsonb, education_score integer, consulted boolean)
language sql
stable security definer
set search_path to 'public'
as $function$
  select
    p.id,
    p.name,
    p.created_at,
    p.last_active_at,
    c.training_intent,
    c.education_willingness,
    coalesce(c.start_timing_intent, c.desired_start_timing),
    r.completed_at,
    r.recommended_occupations -> 0 ->> 'occupationName',
    nullif(r.recommended_occupations -> 0 ->> 'totalScore', '')::numeric::integer,
    coalesce(r.recommended_occupations -> 0 -> 'requiredQualifications', '[]'::jsonb),
    coalesce(r.extracted_profile -> 'heldQualifications', '[]'::jsonb)
      || coalesce((
        select jsonb_agg(q.name)
        from public.user_qualifications uq
        join public.qualifications q on q.id = uq.qualification_id
        where uq.user_id = p.id and uq.status = 'held'
      ), '[]'::jsonb),
    nullif(r.dimension_scores ->> 'education_willingness', '')::numeric::integer,
    exists (select 1 from public.consultation_requests x where x.user_id = p.id and x.status <> 'spam')
  from public.profiles p
  left join public.career_profiles c on c.user_id = p.id
  left join lateral (
    select ar.completed_at, ar.recommended_occupations, ar.extracted_profile, ar.dimension_scores
    from public.assessment_results ar
    where ar.user_id = p.id
    order by ar.completed_at desc nulls last
    limit 1
  ) r on true
  where p.role = 'USER'
  order by p.created_at desc, p.id;
$function$;

-- 관리자 화면은 서버(service_role)로만 부른다(0090 과 같은 원칙).
revoke all on function public.admin_member_journey() from public, anon, authenticated;
revoke all on function public.admin_upsell_members() from public, anon, authenticated;
grant execute on function public.admin_member_journey() to service_role;
grant execute on function public.admin_upsell_members() to service_role;
