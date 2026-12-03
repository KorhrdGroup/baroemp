-- 0098_stats_usage_patterns.sql
-- 통계 > 이용 패턴 탭. 모두 관리자 서버(service_role)만 부른다.
-- 사람 = 회원 아이디, 없으면 익명 아이디. 관리자 계정 · 관리자 화면 · 시험 경로(/curl-test)는 뺀다.
-- 방문 = 같은 사람의 기록 사이가 p_gap_minutes(기본 30분) 넘게 끊기면 새 방문.
-- 다시 실행해도 안전하게 작성했다.

/* 화면 주소 정리: 아이디(uuid · 숫자)는 :id 로, ?뒤와 끝 / 는 뗀다. */
create or replace function public.stats_norm_path(p text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(regexp_replace(
    regexp_replace(
      regexp_replace(split_part(p, '?', 1), '[0-9a-fA-F-]{36}', ':id', 'g'),
      '/[0-9]+(/|$)', '/:id\1', 'g'),
    '(.)/$', '\1'), ''), '/');
$$;

/* 기간 안 기록을 한 줄로: 서비스 기록(activity_events) + 화면 기록(ui_events). */
create or replace function public.stats_events(p_since timestamptz, p_until timestamptz)
returns table (person text, user_id uuid, event_type text, path text, source text, occurred_at timestamptz)
language sql stable security definer set search_path = public as $$
  select coalesce(e.user_id::text, e.anonymous_id), e.user_id, e.event_type, null::text, e.source, e.occurred_at
  from public.activity_events e
  left join public.profiles p on p.id = e.user_id
  where e.occurred_at >= p_since and e.occurred_at < p_until
    and coalesce(e.user_id::text, e.anonymous_id) is not null
    and (e.user_id is null or p.role = 'USER')
  union all
  select coalesce(u.user_id::text, u.anonymous_id), u.user_id, u.event_type, public.stats_norm_path(u.path), u.source, u.occurred_at
  from public.ui_events u
  left join public.profiles p on p.id = u.user_id
  where u.occurred_at >= p_since and u.occurred_at < p_until
    and coalesce(u.user_id::text, u.anonymous_id) is not null
    and (u.user_id is null or p.role = 'USER')
    and coalesce(u.path, '') !~ '^/(admin|curl-test)';
$$;

/* 기록마다 방문 번호를 붙인다. */
create or replace function public.stats_visit_events(p_since timestamptz, p_until timestamptz, p_gap_minutes int)
returns table (person text, user_id uuid, event_type text, path text, source text, occurred_at timestamptz, visit_no bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select s.*,
      case when lag(s.occurred_at) over w is null
             or s.occurred_at - lag(s.occurred_at) over w > make_interval(mins => p_gap_minutes)
           then 1 else 0 end as brk
    from public.stats_events(p_since, p_until) s
    window w as (partition by s.person order by s.occurred_at)
  )
  select e.person, e.user_id, e.event_type, e.path, e.source, e.occurred_at,
    sum(e.brk) over (partition by e.person order by e.occurred_at rows unbounded preceding)
  from e;
$$;

/* 방문 한 줄씩: 시작 · 끝 · 본 화면 수 · 첫 기록이 어디(웹/앱)였나. */
create or replace function public.stats_visits(p_since timestamptz, p_until timestamptz, p_gap_minutes int)
returns table (person text, visit_no bigint, started_at timestamptz, ended_at timestamptz, screens bigint, first_source text)
language sql stable security definer set search_path = public as $$
  select v.person, v.visit_no, min(v.occurred_at), max(v.occurred_at),
    count(*) filter (where v.event_type = 'screen_viewed' and v.path is not null),
    (array_agg(v.source order by v.occurred_at))[1]
  from public.stats_visit_events(p_since, p_until, p_gap_minutes) v
  group by v.person, v.visit_no;
$$;

/* 요일(1=월 ~ 7=일) × 시간(한국 시각)별 들어온 사람 수 */
create or replace function public.admin_stats_usage_heatmap(p_since timestamptz, p_until timestamptz)
returns table (dow int, hour int, people bigint)
language sql stable security definer set search_path = public as $$
  select extract(isodow from s.occurred_at at time zone 'Asia/Seoul')::int,
    extract(hour from s.occurred_at at time zone 'Asia/Seoul')::int,
    count(distinct s.person)
  from public.stats_events(p_since, p_until) s
  group by 1, 2;
$$;

/*
  방문 요약. 머무는 시간 = 기록이 2개 이상인 방문의 첫~끝 시간(1개뿐이면 길이를 알 수 없어 뺀다).
  보는 화면 = 화면 기록이 있는 방문의 화면 수. 다시 오기까지 = 같은 사람의 방문 시작 간격.
*/
create or replace function public.admin_stats_visit_summary(p_since timestamptz, p_until timestamptz, p_gap_minutes int)
returns table (visits bigint, median_minutes numeric, median_screens numeric, app_share numeric, median_gap_days numeric)
language sql stable security definer set search_path = public as $$
  with v as (select * from public.stats_visits(p_since, p_until, p_gap_minutes)),
  gaps as (
    select extract(epoch from v.started_at - lag(v.started_at) over (partition by v.person order by v.started_at)) / 86400.0 as gap
    from v
  )
  select count(*),
    round((percentile_cont(0.5) within group (order by extract(epoch from v.ended_at - v.started_at) / 60.0)
      filter (where v.ended_at > v.started_at))::numeric, 1),
    round((percentile_cont(0.5) within group (order by v.screens) filter (where v.screens > 0))::numeric, 1),
    round(100.0 * count(*) filter (where v.first_source like 'app\_%') / nullif(count(*), 0), 1),
    (select round(percentile_cont(0.5) within group (order by g.gap)::numeric, 1) from gaps g where g.gap is not null)
  from v;
$$;

/* 많이 가는 길: 방문마다 처음 본 화면 3개(같은 화면 연속은 하나로)를 ' > ' 로 잇는다. */
create or replace function public.admin_stats_top_paths(p_since timestamptz, p_until timestamptz, p_gap_minutes int, p_limit int)
returns table (path_chain text, visits bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select v.person, v.visit_no, v.occurred_at, v.path,
      lag(v.path) over (partition by v.person, v.visit_no order by v.occurred_at) as prev
    from public.stats_visit_events(p_since, p_until, p_gap_minutes) v
    where v.event_type = 'screen_viewed' and v.path is not null
  ),
  r as (
    select e.*, row_number() over (partition by e.person, e.visit_no order by e.occurred_at) as rn
    from e where e.prev is distinct from e.path
  ),
  chains as (
    select string_agg(r.path, ' > ' order by r.rn) as chain
    from r where r.rn <= 3
    group by r.person, r.visit_no
  )
  select c.chain, count(*) from chains c group by c.chain order by 2 desc, 1 limit p_limit;
$$;

/*
  상담 신청한 회원 vs 안 한 회원이 무엇을 했나 (회원 1명당 평균).
  신청한 회원은 기간 안 첫 신청 "전" 기록만 센다.
*/
create or replace function public.admin_stats_converter_behavior(p_since timestamptz, p_until timestamptz)
returns table (grp text, members bigint, active_days numeric, job_views numeric, result_views numeric, support_views numeric, bookmarks numeric)
language sql stable security definer set search_path = public as $$
  with conv as (
    select r.user_id, min(r.created_at) as first_at
    from public.consultation_requests r join public.profiles p on p.id = r.user_id
    where p.role = 'USER' and r.status <> 'spam' and r.created_at >= p_since and r.created_at < p_until
    group by r.user_id
  ),
  ev as (
    select a.user_id, a.event_type, a.occurred_at
    from public.activity_events a join public.profiles p on p.id = a.user_id
    where p.role = 'USER' and a.occurred_at >= p_since and a.occurred_at < p_until
  ),
  people as (
    select c.user_id, 'converted'::text as grp from conv c
    union
    select distinct ev.user_id, 'others' from ev where not exists (select 1 from conv c where c.user_id = ev.user_id)
  ),
  per as (
    select pp.grp, pp.user_id,
      count(distinct (ev.occurred_at at time zone 'Asia/Seoul')::date) as days,
      count(*) filter (where ev.event_type = 'job_detail_viewed') as jobs,
      count(*) filter (where ev.event_type = 'assessment_result_viewed') as results,
      count(*) filter (where ev.event_type in ('support_viewed', 'support_match_viewed')) as supports,
      count(*) filter (where ev.event_type = 'job_bookmarked') as marks
    from people pp
    left join conv c on c.user_id = pp.user_id
    left join ev on ev.user_id = pp.user_id and (c.first_at is null or ev.occurred_at < c.first_at)
    group by pp.grp, pp.user_id
  ),
  g(grp) as (values ('converted'), ('others'))
  select g.grp, count(per.user_id),
    coalesce(round(avg(per.days), 1), 0), coalesce(round(avg(per.jobs), 1), 0), coalesce(round(avg(per.results), 1), 0),
    coalesce(round(avg(per.supports), 1), 0), coalesce(round(avg(per.marks), 1), 0)
  from g left join per on per.grp = g.grp
  group by g.grp order by g.grp;
$$;

/*
  떠나는 화면: 마지막 기록이 p_inactive_days 일보다 오래된 회원의 마지막 화면.
  total = 그런 회원 중 화면 기록이 있는 사람 수(비율의 바탕).
*/
create or replace function public.admin_stats_exit_screens(p_inactive_days int, p_limit int)
returns table (screen text, people bigint, total bigint)
language sql stable security definer set search_path = public as $$
  with last_seen as (
    select x.user_id, max(x.occurred_at) as last_at from (
      select a.user_id, a.occurred_at from public.activity_events a where a.user_id is not null
      union all
      select u.user_id, u.occurred_at from public.ui_events u where u.user_id is not null
    ) x group by x.user_id
  ),
  inactive as (
    select l.user_id from last_seen l join public.profiles p on p.id = l.user_id
    where p.role = 'USER' and l.last_at < now() - make_interval(days => p_inactive_days)
  ),
  last_screen as (
    select distinct on (u.user_id) u.user_id, public.stats_norm_path(u.path) as screen
    from public.ui_events u join inactive i on i.user_id = u.user_id
    where u.event_type = 'screen_viewed' and u.path is not null and u.path !~ '^/(admin|curl-test)'
    order by u.user_id, u.occurred_at desc
  )
  select s.screen, count(*), (select count(*) from last_screen)
  from last_screen s group by s.screen order by 2 desc, 1 limit p_limit;
$$;

/* 나이대별로 어떤 서비스를 쓰나. members = 그 나이대에서 기간 안 활동한 회원 수. */
create or replace function public.admin_stats_age_service(p_since timestamptz, p_until timestamptz)
returns table (age_group text, service text, people bigint, members bigint)
language sql stable security definer set search_path = public as $$
  with ev as (
    select a.user_id, coalesce(c.age_group, 'unknown') as age_group,
      case
        when a.event_type like 'assessment%' then 'assessment'
        when a.event_type like 'job%' then 'jobs'
        when a.event_type like 'support%' then 'support'
        when a.event_type like 'resume%' or a.event_type like 'cover_letter%' then 'resume'
      end as service
    from public.activity_events a
    join public.profiles p on p.id = a.user_id
    left join public.career_profiles c on c.user_id = a.user_id
    where p.role = 'USER' and a.occurred_at >= p_since and a.occurred_at < p_until
  ),
  m as (select ev.age_group, count(distinct ev.user_id) as members from ev group by ev.age_group)
  select ev.age_group, ev.service, count(distinct ev.user_id), m.members
  from ev join m on m.age_group = ev.age_group
  where ev.service is not null
  group by ev.age_group, ev.service, m.members
  order by 1, 2;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.stats_norm_path(text)',
    'public.stats_events(timestamptz, timestamptz)',
    'public.stats_visit_events(timestamptz, timestamptz, int)',
    'public.stats_visits(timestamptz, timestamptz, int)',
    'public.admin_stats_usage_heatmap(timestamptz, timestamptz)',
    'public.admin_stats_visit_summary(timestamptz, timestamptz, int)',
    'public.admin_stats_top_paths(timestamptz, timestamptz, int, int)',
    'public.admin_stats_converter_behavior(timestamptz, timestamptz)',
    'public.admin_stats_exit_screens(int, int)',
    'public.admin_stats_age_service(timestamptz, timestamptz)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
