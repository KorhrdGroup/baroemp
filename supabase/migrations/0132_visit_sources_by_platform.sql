-- 0132_visit_sources_by_platform.sql
-- 유입 경로를 들어온 곳(웹 · 아이폰 앱 · 안드로이드 앱)별로 나눠 보기. 새 함수 두 개만 더하고, 지금 쓰는 0130 함수는 건드리지 않는다.
--  1) admin_stats_visit_sources: 0130 의 admin_stats_channel_funnel 과 같은 규칙 + platform(처음 들어온 곳) + glanced(기록이 딱 하나인 사람. 로봇이 섞인다).
--  2) admin_stats_signup_platforms: 0130 의 admin_stats_signup_sources 와 같은 규칙. 가입 완료 기록이 없는 회원을 "웹"이 아니라 unknown 으로 센다
--     (12-21 시험 기록 정리로 기록이 지워진 회원이 모두 웹 가입으로 보였다).
-- 다시 실행해도 안전하고, 배포 전에 먼저 적용해도 된다.

create or replace function public.admin_stats_visit_sources(p_since timestamptz, p_until timestamptz)
returns table (platform text, channel text, visitors bigint, glanced bigint, signups bigint, completed bigint, consultations bigint)
language sql stable security definer set search_path = public as $$
  with raw as (
    -- source 'server' 는 크론 · 스크립트가 남긴 것이라 방문이 아니다.
    select e.user_id, e.anonymous_id, e.utm_source, e.event_type, e.occurred_at, e.source
    from public.activity_events e
    where e.occurred_at >= p_since and e.occurred_at < p_until and coalesce(e.source, 'web') <> 'server'
    union all
    select u.user_id, u.anonymous_id, u.utm_source, u.event_type, u.occurred_at, u.source
    from public.ui_events u
    where u.occurred_at >= p_since and u.occurred_at < p_until
      and coalesce(u.path, '') !~ '^/(admin|curl-test)'
  ),
  -- 비회원 번호 → 회원(0130 과 같은 규칙: 처음 이어진 회원 하나).
  links as (
    select distinct on (anonymous_id) anonymous_id, user_id
    from public.anonymous_identity_links order by anonymous_id, linked_at, user_id
  ),
  who as (
    select coalesce(r.user_id, l.user_id) as user_id, r.anonymous_id, r.utm_source, r.event_type, r.occurred_at, r.source
    from raw r left join links l on r.user_id is null and l.anonymous_id = r.anonymous_id
  ),
  ev as (
    select coalesce(w.user_id::text, w.anonymous_id) as person, w.user_id, lower(btrim(w.utm_source)) as utm_source, w.event_type, w.occurred_at,
      case when w.source in ('app_ios', 'app_android') then w.source else 'web' end as platform
    from who w
    left join public.profiles p on p.id = w.user_id
    where coalesce(w.user_id::text, w.anonymous_id) is not null
      and (w.user_id is null or p.role = 'USER' and not p.is_test)
  ),
  -- 기간 안 첫 기록의 경로와 들어온 곳. 한 사람은 한 줄에만 센다.
  first_touch as (
    select distinct on (person) person, platform, coalesce(nullif(utm_source, ''), '(direct)') as channel
    from ev order by person, occurred_at, (coalesce(utm_source, '') = '')
  ),
  per_person as (
    select f.platform, f.channel, f.person, count(*) = 1 as glanced,
      bool_or(ev.event_type = 'signup_completed') as signed,
      bool_or(ev.event_type in ('assessment_completed', 'assessment_ai_completed')) as done,
      max(ev.user_id::text) as uid
    from first_touch f join ev on ev.person = f.person
    group by f.platform, f.channel, f.person
  )
  select p.platform, p.channel, count(*), count(*) filter (where p.glanced), count(*) filter (where p.signed), count(*) filter (where p.done),
    count(*) filter (where p.uid is not null and exists (
      select 1 from public.consultation_requests r
      where r.user_id::text = p.uid and r.status <> 'spam' and r.created_at >= p_since and r.created_at < p_until))
  from per_person p
  group by p.platform, p.channel
  order by 3 desc, 1, 2;
$$;

create or replace function public.admin_stats_signup_platforms(p_since timestamptz, p_until timestamptz)
returns table (channel text, members bigint, web bigint, ios bigint, android bigint, unknown bigint, answered bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select
      nullif(lower(btrim(a.utm_source)), '') as recorded,
      nullif(a.self_source, '') as self_source,
      (select e.source from public.activity_events e
        where e.user_id = p.id and e.event_type = 'signup_completed' order by e.occurred_at limit 1) as platform
    from public.profiles p
    left join public.user_acquisition a on a.user_id = p.id
    where p.role = 'USER' and not p.is_test and p.created_at >= p_since and p.created_at < p_until
  )
  select coalesce(m.recorded, m.self_source, '(unknown)'), count(*),
    count(*) filter (where m.platform = 'web'),
    count(*) filter (where m.platform = 'app_ios'),
    count(*) filter (where m.platform = 'app_android'),
    count(*) filter (where coalesce(m.platform, '') not in ('web', 'app_ios', 'app_android')),
    count(*) filter (where m.recorded is null and m.self_source is not null)
  from m
  group by 1
  order by 2 desc, 1;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_stats_visit_sources(timestamptz, timestamptz)',
    'public.admin_stats_signup_platforms(timestamptz, timestamptz)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 롤백: drop function if exists public.admin_stats_visit_sources(timestamptz, timestamptz);
--   drop function if exists public.admin_stats_signup_platforms(timestamptz, timestamptz);
