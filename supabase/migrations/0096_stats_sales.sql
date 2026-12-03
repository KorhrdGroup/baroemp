-- 0096_stats_sales.sql (다시 실행해도 안전)
-- 관리자 > 통계 > 영업: 상담 처리 속도 · 어디서 왔나 · 영업 정보 채움률 · 자격증별 진행중 공고 표.
-- 서버(service_role)만 부른다. 날짜 경계는 한국 기준(호출하는 쪽이 한국 자정으로 넘긴다).

/* 상담을 '새 신청'에서 처음 다른 상태로 바꾼 시각. handled_at 은 바꿀 때마다 덮어써져 "처음"을 알 수 없다. */
alter table public.consultation_requests add column if not exists first_handled_at timestamptz;
-- 트리거보다 먼저: 이미 처리된 건은 마지막 처리 시각으로 채워 둔다(처음 시각은 남아 있지 않음).
update public.consultation_requests set first_handled_at = handled_at
 where first_handled_at is null and status <> 'new' and handled_at is not null;

create or replace function public.consultation_set_first_handled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'new' and new.status <> 'new' and old.first_handled_at is null then
    new.first_handled_at := now();
  end if;
  return new;
end $$;
drop trigger if exists consultation_first_handled on public.consultation_requests;
create trigger consultation_first_handled before update of status on public.consultation_requests
  for each row execute function public.consultation_set_first_handled();
revoke all on function public.consultation_set_first_handled() from public, anon, authenticated;

/* 직업 필요 자격마다 진행중 공고 수 · 평균 월급. 공고 8만 건을 화면마다 세지 않도록 하루 한 번 미리 센다. */
create table if not exists public.cert_demand_daily (
  name text primary key,
  open_jobs int not null,
  avg_monthly_salary int,
  refreshed_at timestamptz not null default now()
);
alter table public.cert_demand_daily enable row level security;
revoke all on table public.cert_demand_daily from public, anon, authenticated;
grant all on table public.cert_demand_daily to service_role;

create or replace function public.refresh_cert_demand()
returns int language plpgsql security definer set search_path = public set statement_timeout = '120s' as $$
declare n int;
begin
  with names as (
    select distinct trim(replace(q, '(우대)', '')) as name
    from public.occupations o, jsonb_array_elements_text(coalesce(o.required_qualifications, '[]'::jsonb)) q
    where o.status = 'published'
  ),
  -- 공고 글에는 "사회복지사 2급"보다 "사회복지사"로 적힌 경우가 훨씬 많다(161건 vs 2,518건).
  -- 그래서 끝의 " N급" · " 면허" · 괄호를 뗀 말로 찾는다. 표의 이름(name)은 원래대로 둔다.
  quals as (
    select name, trim(regexp_replace(regexp_replace(name, '\s*\(.*\)$', ''), '\s+([0-9]급|면허)$', '')) as keyword
    from names
  ),
  open_jobs as (
    select title, coalesce(qualification_requirements::text, '') as q, salary_type, salary_min
    from public.jobs
    where is_active and (apply_deadline is null or apply_deadline >= now())
  ),
  counted as (
    select qs.name, count(j.title)::int as open_jobs,
      round(avg(j.salary_min) filter (where j.salary_type = 'monthly' and j.salary_min between 1000000 and 10000000))::int
        as avg_monthly_salary
    from quals qs
    left join open_jobs j on (j.q ilike '%' || qs.keyword || '%' or j.title ilike '%' || qs.keyword || '%')
    where qs.keyword <> ''
    group by qs.name
  )
  insert into public.cert_demand_daily as d (name, open_jobs, avg_monthly_salary, refreshed_at)
  select name, open_jobs, avg_monthly_salary, now() from counted
  on conflict (name) do update
    set open_jobs = excluded.open_jobs, avg_monthly_salary = excluded.avg_monthly_salary, refreshed_at = excluded.refreshed_at;
  get diagnostics n = row_count;
  -- 직업 목록에서 빠진 자격은 지운다(이번에 갱신 안 된 행).
  delete from public.cert_demand_daily where refreshed_at < now();
  return n;
end $$;

/* 상담 처리 속도: 기간 안 신청의 처리까지 시간 중앙값(시간) + 지금 '새 신청'으로 p_wait_hours 넘게 남은 건수. */
create or replace function public.admin_stats_consultation_speed(p_since timestamptz, p_until timestamptz, p_wait_hours int)
returns table (handled bigint, median_hours numeric, waiting_over bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*) filter (where first_handled_at is not null),
    round((percentile_cont(0.5) within group (order by extract(epoch from first_handled_at - created_at) / 3600.0)
           filter (where first_handled_at is not null))::numeric, 1),
    (select count(*) from public.consultation_requests
      where status = 'new' and created_at < now() - make_interval(hours => p_wait_hours))
  from public.consultation_requests
  where status <> 'spam' and created_at >= p_since and created_at < p_until;
$$;

/*
  어디서 왔나: 사람마다 기간 안 첫 기록의 utm_source 를 "처음 들어온 경로"로 본다.
  회원은 회원 아이디로, 비회원은 익명 아이디로 센다. 꼬리표가 없으면 '(direct)'.
*/
create or replace function public.admin_stats_channel_funnel(p_since timestamptz, p_until timestamptz)
returns table (channel text, visitors bigint, signups bigint, completed bigint, consultations bigint)
language sql stable security definer set search_path = public as $$
  with ev as (
    select coalesce(e.user_id::text, e.anonymous_id) as person, e.user_id, e.utm_source, e.event_type, e.occurred_at
    from public.activity_events e
    where e.occurred_at >= p_since and e.occurred_at < p_until
      and coalesce(e.user_id::text, e.anonymous_id) is not null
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

/* 영업 정보 채움률. 회원 기준 3개 + 기간 안 방문자 기준 1개(들어온 경로). */
create or replace function public.admin_stats_fill_rates(p_since timestamptz, p_until timestamptz)
returns table (item text, filled bigint, total bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select p.id, p.marketing_consent, c.training_intent, c.age_group
    from public.profiles p left join public.career_profiles c on c.user_id = p.id
    where p.role = 'USER'
  ),
  v as (
    select coalesce(user_id::text, anonymous_id) as person, bool_or(coalesce(utm_source, '') <> '') as tagged
    from public.activity_events
    where occurred_at >= p_since and occurred_at < p_until and coalesce(user_id::text, anonymous_id) is not null
    group by 1
  )
  select 'training_intent', count(*) filter (where training_intent is not null), count(*) from m
  union all select 'age_group', count(*) filter (where age_group is not null), count(*) from m
  union all select 'utm', count(*) filter (where tagged), count(*) from v
  union all select 'marketing', count(*) filter (where marketing_consent), count(*) from m;
$$;

revoke all on function public.refresh_cert_demand() from public, anon, authenticated;
revoke all on function public.admin_stats_consultation_speed(timestamptz, timestamptz, int) from public, anon, authenticated;
revoke all on function public.admin_stats_channel_funnel(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_stats_fill_rates(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.refresh_cert_demand() to service_role;
grant execute on function public.admin_stats_consultation_speed(timestamptz, timestamptz, int) to service_role;
grant execute on function public.admin_stats_channel_funnel(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_stats_fill_rates(timestamptz, timestamptz) to service_role;
