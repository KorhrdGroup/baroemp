-- 0101_stats_converter_basis.sql (다시 실행해도 안전)
-- 12-03 Opus 재리뷰 반영: "상담 신청한 회원은 무엇을 했나"의 신청 회원 기준을 하나로 맞춘다.
-- 신청 회원 = 기간 안에 상담을 신청했고, 첫 신청 "전"에 (고른 쪽 · 전체) 기록이 있는 회원.
-- 예전에는 웹/앱을 고르면 신청 뒤 기록만 있어도 넣었고(평균이 0쪽으로 끌려감), 전체일 때는 기록이 없어도 넣어
-- "전체 3명 · 웹 2명 · 앱 0명"처럼 숫자가 서로 안 맞을 수 있었다.

create or replace function public.admin_stats_converter_behavior(p_since timestamptz, p_until timestamptz, p_source text default null)
returns table (grp text, members bigint, active_days numeric, job_views numeric, result_views numeric, support_views numeric, bookmarks numeric)
language sql stable security definer set search_path = public as $$
  with ev as (
    select a.user_id, a.event_type, a.occurred_at
    from public.activity_events a join public.profiles p on p.id = a.user_id
    where p.role = 'USER' and a.occurred_at >= p_since and a.occurred_at < p_until
      and public.stats_source_match(a.source, p_source)
  ),
  applied as (
    select r.user_id, min(r.created_at) as first_at
    from public.consultation_requests r join public.profiles p on p.id = r.user_id
    where p.role = 'USER' and r.status <> 'spam' and r.created_at >= p_since and r.created_at < p_until
    group by r.user_id
  ),
  conv as (
    select a.* from applied a
    where exists (select 1 from ev where ev.user_id = a.user_id and ev.occurred_at < a.first_at)
  ),
  people as (
    select c.user_id, 'converted'::text as grp from conv c
    union
    -- 신청했지만 신청 전 기록이 없는 사람은 어느 쪽에도 넣지 않는다(비교할 행동이 없음).
    select distinct ev.user_id, 'others' from ev where not exists (select 1 from applied a where a.user_id = ev.user_id)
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
revoke all on function public.admin_stats_converter_behavior(timestamptz, timestamptz, text) from public, anon, authenticated;
grant execute on function public.admin_stats_converter_behavior(timestamptz, timestamptz, text) to service_role;
