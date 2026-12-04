-- 0087_admin_upsell_members_rpc.sql
-- 관리자 > 업셀링 분류. 회원(USER)마다 한 줄: 교육 의향 단계 · 취업 희망 시기 · 최근 진단 1순위 직업과 필요 자격 · 보유 자격 · 상담 여부.
-- 분류 규칙은 화면(서비스)에서 정한다. 서버(service role)만 부른다. 다시 실행해도 안전하게.

create or replace function public.admin_upsell_members()
returns table (
  id uuid,
  name text,
  created_at timestamptz,
  last_active_at timestamptz,
  training_intent text,
  education_willingness boolean,
  desired_start_timing text,
  assessed_at timestamptz,
  top_occupation text,
  top_score integer,
  required_qualifications jsonb,
  held_qualifications jsonb,
  education_score integer,
  consulted boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.name,
    p.created_at,
    p.last_active_at,
    c.training_intent,
    c.education_willingness,
    c.desired_start_timing,
    r.completed_at,
    r.recommended_occupations -> 0 ->> 'occupationName',
    nullif(r.recommended_occupations -> 0 ->> 'totalScore', '')::numeric::integer,
    coalesce(r.recommended_occupations -> 0 -> 'requiredQualifications', '[]'::jsonb),
    coalesce(r.extracted_profile -> 'heldQualifications', '[]'::jsonb),
    nullif(r.dimension_scores ->> 'education_willingness', '')::numeric::integer,
    exists (select 1 from public.consultations x where x.user_id = p.id)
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
$$;

revoke all on function public.admin_upsell_members() from public, anon, authenticated;
grant execute on function public.admin_upsell_members() to service_role;
