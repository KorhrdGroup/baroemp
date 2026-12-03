-- 0100_stats_review_fixes.sql (다시 실행해도 안전)
-- 12-03 Opus 리뷰 반영.
-- ① 관리자 계정이 상담 신청 · 처리 속도 · 어디서 왔나 · 채움률에 섞이던 것 빼기(비회원 신청은 그대로 센다).
-- ② 자격증 공고 수 갱신을 자격 몇 개씩 나눠 돌리기.
--    서버에서 부르면 8초 시간 제한이 걸리는데(함수 안 statement_timeout 은 이미 시작된 문장에 안 먹는다)
--    자격 15개를 한 번에 세면 8초가 넘었다. 서비스가 이름 목록을 받아 몇 개씩 나눠 부른다.
-- ③ 자격 이름 맞추기를 띄어쓰기 무시로("1종 보통 운전면허" = "1종보통운전면허"), % · _ 글자는 글자 그대로.

/* ① 숫자 카드: 상담 신청에서 관리자 계정 신청 빼기 */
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
  select 'consultations', count(*) from public.consultation_requests r
    left join public.profiles p on p.id = r.user_id
   where r.status <> 'spam' and r.created_at >= p_since and r.created_at < p_until
     and (r.user_id is null or p.role = 'USER')
  union all
  select 'active_members', count(distinct e.user_id)
    from public.activity_events e join users u on u.id = e.user_id
   where e.occurred_at >= p_since and e.occurred_at < p_until;
$$;

/* ① 상담 처리 속도: 관리자 계정 신청 빼기 */
create or replace function public.admin_stats_consultation_speed(p_since timestamptz, p_until timestamptz, p_wait_hours int)
returns table (handled bigint, median_hours numeric, waiting_over bigint)
language sql stable security definer set search_path = public as $$
  with reqs as (
    select r.* from public.consultation_requests r
    left join public.profiles p on p.id = r.user_id
    where r.status <> 'spam' and (r.user_id is null or p.role = 'USER')
  )
  select
    count(*) filter (where first_handled_at is not null),
    round((percentile_cont(0.5) within group (order by extract(epoch from first_handled_at - created_at) / 3600.0)
           filter (where first_handled_at is not null))::numeric, 1),
    (select count(*) from reqs w where w.status = 'new' and w.created_at < now() - make_interval(hours => p_wait_hours))
  from reqs
  where created_at >= p_since and created_at < p_until;
$$;

/* ① 어디서 왔나: 관리자 계정 기록 빼기 */
create or replace function public.admin_stats_channel_funnel(p_since timestamptz, p_until timestamptz)
returns table (channel text, visitors bigint, signups bigint, completed bigint, consultations bigint)
language sql stable security definer set search_path = public as $$
  with ev as (
    select coalesce(e.user_id::text, e.anonymous_id) as person, e.user_id, e.utm_source, e.event_type, e.occurred_at
    from public.activity_events e
    left join public.profiles p on p.id = e.user_id
    where e.occurred_at >= p_since and e.occurred_at < p_until
      and coalesce(e.user_id::text, e.anonymous_id) is not null
      and (e.user_id is null or p.role = 'USER')
  ),
  first_touch as (
    select distinct on (person) person, coalesce(nullif(utm_source, ''), '(direct)') as channel
    from ev order by person, occurred_at
  ),
  per_person as (
    select f.channel, f.person,
      bool_or(ev.event_type = 'signup_completed') as signed,
      bool_or(ev.event_type in ('assessment_completed', 'assessment_ai_completed')) as done,
      max(ev.user_id::text) as uid
    from first_touch f join ev on ev.person = f.person
    group by f.channel, f.person
  )
  select p.channel, count(*), count(*) filter (where p.signed), count(*) filter (where p.done),
    count(*) filter (where p.uid is not null and exists (
      select 1 from public.consultation_requests r
      where r.user_id::text = p.uid and r.status <> 'spam' and r.created_at >= p_since and r.created_at < p_until))
  from per_person p
  group by p.channel
  order by 2 desc;
$$;

/* ① 채움률: "들어온 경로" 바탕에서 관리자 계정 빼기 */
create or replace function public.admin_stats_fill_rates(p_since timestamptz, p_until timestamptz)
returns table (item text, filled bigint, total bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select p.id, p.marketing_consent, c.training_intent, c.age_group
    from public.profiles p left join public.career_profiles c on c.user_id = p.id
    where p.role = 'USER'
  ),
  v as (
    select coalesce(e.user_id::text, e.anonymous_id) as person, bool_or(coalesce(e.utm_source, '') <> '') as tagged
    from public.activity_events e
    left join public.profiles p on p.id = e.user_id
    where e.occurred_at >= p_since and e.occurred_at < p_until
      and coalesce(e.user_id::text, e.anonymous_id) is not null
      and (e.user_id is null or p.role = 'USER')
    group by 1
  )
  select 'training_intent', count(*) filter (where training_intent is not null), count(*) from m
  union all select 'age_group', count(*) filter (where age_group is not null), count(*) from m
  union all select 'utm', count(*) filter (where tagged), count(*) from v
  union all select 'marketing', count(*) filter (where marketing_consent), count(*) from m;
$$;

/* ② 셀 자격 이름 목록(직업 필요 자격, "(우대)" 뗀 이름) */
create or replace function public.cert_demand_names()
returns table (name text)
language sql stable security definer set search_path = public as $$
  select distinct trim(replace(q, '(우대)', ''))
  from public.occupations o, jsonb_array_elements_text(coalesce(o.required_qualifications, '[]'::jsonb)) q
  where o.status = 'published' and trim(replace(q, '(우대)', '')) <> ''
  order by 1;
$$;

/*
  ② 이름 몇 개만 세어 표에 넣는다.
  공고 글에는 "사회복지사 2급"보다 "사회복지사"로 적힌 경우가 훨씬 많아(161건 vs 2,518건)
  끝의 " N급" · " 면허" · 괄호를 뗀 말을, 띄어쓰기를 무시하고 찾는다. 표의 이름(name)은 원래대로 둔다.
*/
create or replace function public.refresh_cert_demand_batch(p_names text[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with quals as (
    select x.name,
      replace(replace(replace(replace(
        trim(regexp_replace(regexp_replace(x.name, '\s*\(.*\)$', ''), '\s+([0-9]급|면허)$', '')),
        ' ', ''), '\', '\\'), '%', '\%'), '_', '\_') as pattern
    from unnest(p_names) as x(name)
  ),
  open_jobs as (
    select replace(coalesce(qualification_requirements::text, '') || ' ' || coalesce(title, ''), ' ', '') as hay,
      salary_type, salary_min
    from public.jobs
    where is_active and (apply_deadline is null or apply_deadline >= now())
  ),
  counted as (
    select qs.name, count(j.hay)::int as open_jobs,
      round(avg(j.salary_min) filter (where j.salary_type = 'monthly' and j.salary_min between 1000000 and 10000000))::int
        as avg_monthly_salary
    from quals qs
    left join open_jobs j on j.hay ilike '%' || qs.pattern || '%'
    where qs.pattern <> ''
    group by qs.name
  )
  insert into public.cert_demand_daily as d (name, open_jobs, avg_monthly_salary, refreshed_at)
  select name, open_jobs, avg_monthly_salary, now() from counted
  on conflict (name) do update
    set open_jobs = excluded.open_jobs, avg_monthly_salary = excluded.avg_monthly_salary, refreshed_at = excluded.refreshed_at;
  get diagnostics n = row_count;
  return n;
end $$;

/* ② 직업에서 빠진 자격 줄 지우기(모든 묶음을 센 뒤 한 번) */
create or replace function public.prune_cert_demand(p_keep text[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.cert_demand_daily where not (name = any (p_keep));
  get diagnostics n = row_count;
  return n;
end $$;

/* SQL 창에서 손으로 한 번에 돌릴 때(시간 제한 없는 곳). 크론은 서비스가 나눠 부른다. */
create or replace function public.refresh_cert_demand()
returns int language plpgsql security definer set search_path = public as $$
declare all_names text[]; n int;
begin
  select coalesce(array_agg(name), '{}') into all_names from public.cert_demand_names();
  n := public.refresh_cert_demand_batch(all_names);
  perform public.prune_cert_demand(all_names);
  return n;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_stats_overview(timestamptz, timestamptz)',
    'public.admin_stats_consultation_speed(timestamptz, timestamptz, int)',
    'public.admin_stats_channel_funnel(timestamptz, timestamptz)',
    'public.admin_stats_fill_rates(timestamptz, timestamptz)',
    'public.cert_demand_names()',
    'public.refresh_cert_demand_batch(text[])',
    'public.prune_cert_demand(text[])',
    'public.refresh_cert_demand()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
