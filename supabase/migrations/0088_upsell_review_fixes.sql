-- 0088_upsell_review_fixes.sql (0086 · 0087 리뷰 반영, 다시 실행해도 안전)
-- 1) AI 진단 필수 문항의 "취업 희망 시기"는 회원이 직접 고른 프로필 값(desired_start_timing)을 덮어쓰지 않고 따로 둔다.
--    (덮어쓰면 마이페이지 1단계 · 리드 신호 · 희망조건 포인트가 진단 한 문항으로 바뀐다)
-- 2) 업셀링 분류의 보유 자격은 진단 답 + 회원 자격 원본(user_qualifications)을 합친다.

alter table public.career_profiles add column if not exists start_timing_intent text;
alter table public.career_profiles drop constraint if exists career_profiles_start_timing_intent_check;
alter table public.career_profiles
  add constraint career_profiles_start_timing_intent_check check (
    start_timing_intent is null
    or start_timing_intent in ('immediately', 'within_1_month', 'within_3_months', 'within_6_months', 'undecided')
  );

drop function if exists public.admin_upsell_members();
create function public.admin_upsell_members()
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
    -- 진단 필수 문항 답이 있으면 그것, 없으면 회원이 프로필에 고른 값.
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
