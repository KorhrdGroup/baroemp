-- 0130_acquisition_everywhere.sql
-- 유입 경로를 웹 · 앱 모두에서 보기.
--  1) user_acquisition.self_source: 가입 직후 "어떻게 알고 오셨어요?" 답(건너뛰면 null). 앱 설치 경로는 스토어가 알려 주지 않아 직접 묻는다.
--  2) ui_events.utm_source: 화면 기록에도 경로를 남겨, 둘러보고만 간 방문자까지 "어디서 왔나"에 센다.
--  3) stats_source_match: 이용 패턴을 아이폰 앱 · 안드로이드 앱으로 나눠 고를 수 있게.
--  4) admin_stats_channel_funnel: 화면 기록을 더하고, 가입 전 비회원 기록을 가입한 회원과 한 사람으로 센다.
--  5) admin_stats_signup_sources: 가입 회원을 경로 × 가입한 곳(웹 · 아이폰 · 안드로이드)으로 센다.
-- 다시 실행해도 안전하다. 예전 코드는 새 칸을 쓰지 않으므로 배포 전에 먼저 적용해도 된다.

alter table public.user_acquisition add column if not exists self_source text;
alter table public.user_acquisition add column if not exists self_source_at timestamptz;
comment on column public.user_acquisition.self_source is
  '가입 직후 회원이 고른 "어떻게 알고 오셨어요?" 답. 값은 src/lib/acquisition/channels.ts 의 SIGNUP_SOURCE_OPTIONS.';

alter table public.ui_events add column if not exists utm_source text;
comment on column public.user_acquisition.self_source_at is '답한 시각. 건너뛴 사람은 self_source 없이 시각만 남는다(다시 묻지 않게).';
comment on column public.ui_events.utm_source is '유입 경로(광고 꼬리표 또는 앞에 보던 사이트). activity_events.utm_source 와 같은 값.';

create or replace function public.stats_source_match(p_event_source text, p_source text)
returns boolean language sql immutable set search_path = public as $$
  select case p_source
    when 'app' then coalesce(p_event_source, '') like 'app\_%'
    when 'app_ios' then coalesce(p_event_source, '') = 'app_ios'
    when 'app_android' then coalesce(p_event_source, '') = 'app_android'
    when 'web' then coalesce(p_event_source, 'web') not like 'app\_%'
    else true
  end;
$$;

create or replace function public.admin_stats_channel_funnel(p_since timestamptz, p_until timestamptz)
returns table (channel text, visitors bigint, signups bigint, completed bigint, consultations bigint)
language sql stable security definer set search_path = public as $$
  with raw as (
    select e.user_id, e.anonymous_id, e.utm_source, e.event_type, e.occurred_at
    from public.activity_events e
    where e.occurred_at >= p_since and e.occurred_at < p_until
    union all
    select u.user_id, u.anonymous_id, u.utm_source, u.event_type, u.occurred_at
    from public.ui_events u
    where u.occurred_at >= p_since and u.occurred_at < p_until
      and coalesce(u.path, '') !~ '^/(admin|curl-test)'
  ),
  -- 비회원 번호 → 회원. 가입 · 로그인 때 화면 기록은 회원으로 옮겨지지 않아, 그대로 세면 한 사람이 비회원 · 회원 두 명이 된다.
  -- 공용 컴퓨터는 한 번호에 회원이 여럿일 수 있어 처음 이어진 회원 하나만 쓴다.
  links as (
    select distinct on (anonymous_id) anonymous_id, user_id
    from public.anonymous_identity_links order by anonymous_id, linked_at, user_id
  ),
  who as (
    select coalesce(r.user_id, l.user_id) as user_id, r.anonymous_id, r.utm_source, r.event_type, r.occurred_at
    from raw r left join links l on r.user_id is null and l.anonymous_id = r.anonymous_id
  ),
  ev as (
    select coalesce(w.user_id::text, w.anonymous_id) as person, w.user_id, lower(btrim(w.utm_source)) as utm_source, w.event_type, w.occurred_at
    from who w
    left join public.profiles p on p.id = w.user_id
    where coalesce(w.user_id::text, w.anonymous_id) is not null
      and (w.user_id is null or p.role = 'USER' and not p.is_test)
  ),
  -- 기간 안 첫 기록의 경로. 나중에 누른 광고가 그 전의 가입 · 상담을 가져가지 않게 시간 순서를 지킨다.
  first_touch as (
    select distinct on (person) person, coalesce(nullif(utm_source, ''), '(direct)') as channel
    from ev order by person, occurred_at, (coalesce(utm_source, '') = '')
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

/*
  가입 회원의 경로. 기록된 경로(광고 꼬리표 · 앞 사이트)가 먼저, 없으면 회원이 고른 답, 둘 다 없으면 '(unknown)'.
  answered 는 그중 회원 답으로 안 사람 수. 가입한 곳은 가입 완료 기록(signup_completed)의 source.
*/
create or replace function public.admin_stats_signup_sources(p_since timestamptz, p_until timestamptz)
returns table (channel text, members bigint, web bigint, ios bigint, android bigint, answered bigint)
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
    count(*) filter (where public.stats_source_match(m.platform, 'web')),
    count(*) filter (where m.platform = 'app_ios'),
    count(*) filter (where m.platform = 'app_android'),
    count(*) filter (where m.recorded is null and m.self_source is not null)
  from m
  group by 1
  order by 2 desc, 1;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.stats_source_match(text, text)',
    'public.admin_stats_channel_funnel(timestamptz, timestamptz)',
    'public.admin_stats_signup_sources(timestamptz, timestamptz)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 롤백: 함수는 0099(stats_source_match) · 0100+0104(admin_stats_channel_funnel)로 다시 만들고,
--   drop function if exists public.admin_stats_signup_sources(timestamptz, timestamptz);
--   alter table public.user_acquisition drop column if exists self_source, drop column if exists self_source_at;
--   alter table public.ui_events drop column if exists utm_source;
