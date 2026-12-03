-- 0095_stats_member_overview.sql (다시 실행해도 안전)
-- 관리자 > 통계 > 회원 구성: 숫자 카드 · 단계마다 몇 명 남나 · 다시 찾아온 사람.
-- 회원 = profiles.role = 'USER' (관리자 계정 제외). 날짜 경계는 한국 기준.
-- 서버(service_role)만 부른다.

/*
  기간 하나의 숫자 카드 값. 지난 기간 비교는 같은 함수를 앞 기간으로 한 번 더 부른다.
  signups: 가입 · assessment_completed: 진단을 끝까지 한 사람 · consultations: 상담 신청(스팸 제외) · active_members: 활동한 회원
*/
create or replace function public.admin_stats_overview(p_since timestamptz, p_until timestamptz)
returns table (metric text, value bigint)
language sql stable security definer set search_path = public
as $$
  with users as (select id from public.profiles where role = 'USER')
  select 'signups', count(*) from public.profiles
   where role = 'USER' and created_at >= p_since and created_at < p_until
  union all
  select 'assessment_completed', count(distinct e.user_id)
    from public.activity_events e join users u on u.id = e.user_id
   where e.event_type in ('assessment_completed', 'assessment_ai_completed')
     and e.occurred_at >= p_since and e.occurred_at < p_until
  union all
  select 'consultations', count(*) from public.consultation_requests
   where status <> 'spam' and created_at >= p_since and created_at < p_until
  union all
  select 'active_members', count(distinct e.user_id)
    from public.activity_events e join users u on u.id = e.user_id
   where e.occurred_at >= p_since and e.occurred_at < p_until;
$$;

/* 기간 안에 가입한 사람이 지금까지 어느 단계까지 갔나 (사람 단위, 중복 제외). */
create or replace function public.admin_stats_funnel(p_since timestamptz, p_until timestamptz)
returns table (step text, step_order int, people bigint)
language sql stable security definer set search_path = public
as $$
  with cohort as (
    select id from public.profiles where role = 'USER' and created_at >= p_since and created_at < p_until
  ),
  reached as (
    select e.user_id,
      bool_or(e.event_type in ('assessment_started', 'assessment_ai_started')) as started,
      bool_or(e.event_type in ('assessment_completed', 'assessment_ai_completed')) as completed,
      bool_or(e.event_type = 'assessment_result_viewed') as viewed
    from public.activity_events e join cohort c on c.id = e.user_id
    group by e.user_id
  ),
  consulted as (
    select distinct r.user_id from public.consultation_requests r join cohort c on c.id = r.user_id
    where r.status <> 'spam'
  )
  select 'signup', 1, (select count(*) from cohort)
  union all select 'assessment_started', 2, (select count(*) from reached where started or completed)
  union all select 'assessment_completed', 3, (select count(*) from reached where completed)
  union all select 'result_viewed', 4, (select count(*) from reached where viewed)
  union all select 'consultation', 5, (select count(*) from consulted);
$$;

/*
  가입한 주(한국 기준 월요일 시작)별 재방문.
  1주 뒤 = 가입 1~7일 뒤 활동, 4주 뒤 = 가입 22~28일 뒤 활동.
  *_ready: 그 주 마지막 가입자까지 기간이 다 지났는지(안 지났으면 화면에 "아직").
*/
create or replace function public.admin_stats_retention(p_weeks int)
returns table (week_start date, signups bigint, back_w1 bigint, back_w4 bigint, w1_ready boolean, w4_ready boolean)
language sql stable security definer set search_path = public
as $$
  with members as (
    select p.id, p.created_at, date_trunc('week', p.created_at at time zone 'Asia/Seoul')::date as wk
    from public.profiles p
    where p.role = 'USER'
      and p.created_at >= ((date_trunc('week', now() at time zone 'Asia/Seoul')
                            - make_interval(weeks => greatest(p_weeks, 1) - 1)) at time zone 'Asia/Seoul')
  ),
  back as (
    select m.id,
      exists (select 1 from public.activity_events e where e.user_id = m.id
              and e.occurred_at >= m.created_at + interval '1 day' and e.occurred_at < m.created_at + interval '8 days') as w1,
      exists (select 1 from public.activity_events e where e.user_id = m.id
              and e.occurred_at >= m.created_at + interval '22 days' and e.occurred_at < m.created_at + interval '29 days') as w4
    from members m
  )
  select m.wk, count(*), count(*) filter (where b.w1), count(*) filter (where b.w4),
    now() >= ((m.wk + 15)::timestamp at time zone 'Asia/Seoul'),
    now() >= ((m.wk + 36)::timestamp at time zone 'Asia/Seoul')
  from members m join back b on b.id = m.id
  group by m.wk
  order by m.wk;
$$;

revoke all on function public.admin_stats_overview(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_stats_funnel(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_stats_retention(int) from public, anon, authenticated;
grant execute on function public.admin_stats_overview(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_stats_funnel(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_stats_retention(int) to service_role;
