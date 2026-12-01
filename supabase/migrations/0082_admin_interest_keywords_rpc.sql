-- 0082_admin_interest_keywords_rpc.sql
-- 관리자 > 시각화 > 관심 키워드(버블 · 연결망). 최근 N일 활동 기록에서 사람들이 관심 둔 말을 종류별로 센다.
--   search     : 공고 검색어 (job_search_performed.searchKeyword)
--   occupation : 본 공고의 직종 (job_detail_viewed.occupationCode → job_category_codes.name)
--   region     : 본 공고의 지역 (job_detail_viewed.region, 화면에서 한글 이름으로 바꾼다)
--   support    : 본 지원금 (support_viewed.supportProgramId / title)
-- people = 서로 다른 사람 수(회원 id, 비회원은 anonymous_id). hits = 기록 건수.
-- 서버(service role)만 부른다. 다시 실행해도 안전하게.

create or replace function public.admin_interest_items(p_days int)
returns table (actor text, kind text, key text, label text)
language sql stable security definer set search_path = public
as $$
  with ev as (
    select coalesce(e.user_id::text, e.anonymous_id) as actor, e.event_type, e.metadata
    from public.activity_events e
    where e.occurred_at > now() - make_interval(days => greatest(1, least(p_days, 365)))
      and e.event_type in ('job_search_performed', 'job_detail_viewed', 'support_viewed')
      and coalesce(e.user_id::text, e.anonymous_id) is not null
  )
  select actor, 'search', lower(trim(metadata->>'searchKeyword')), trim(metadata->>'searchKeyword')
    from ev where event_type = 'job_search_performed' and length(trim(coalesce(metadata->>'searchKeyword', ''))) > 0
  union all
  select ev.actor, 'occupation', ev.metadata->>'occupationCode', coalesce(c.name, ev.metadata->>'occupationCode')
    from ev left join public.job_category_codes c on c.code = ev.metadata->>'occupationCode'
    where ev.event_type = 'job_detail_viewed' and coalesce(ev.metadata->>'occupationCode', '') <> ''
  union all
  select actor, 'region', metadata->>'region', metadata->>'region'
    from ev where event_type = 'job_detail_viewed' and coalesce(metadata->>'region', '') <> ''
  union all
  select actor, 'support', coalesce(metadata->>'supportProgramId', metadata->>'title'), metadata->>'title'
    from ev where event_type = 'support_viewed' and coalesce(metadata->>'title', '') <> '';
$$;

create or replace function public.admin_interest_keywords(p_days int)
returns table (kind text, key text, label text, hits bigint, people bigint)
language sql stable security definer set search_path = public
as $$
  select kind, key, label, hits, people from (
    select kind, key, max(label) as label, count(*) as hits, count(distinct actor) as people,
           row_number() over (partition by kind order by count(distinct actor) desc, count(*) desc, key) as rn
    from public.admin_interest_items(p_days)
    group by kind, key
  ) t
  -- 검색어는 자유 입력이라(이름 · 전화번호가 들어올 수 있음) 2명 이상이 찾은 말만 보인다.
  where rn <= 30 and (kind <> 'search' or people >= 2)
  order by people desc, hits desc;
$$;

-- 이 말에 관심 둔 사람들이 함께 관심 둔 다른 말(종류마다 상위 8개).
create or replace function public.admin_interest_related(p_days int, p_kind text, p_key text)
returns table (kind text, key text, label text, hits bigint, people bigint)
language sql stable security definer set search_path = public
as $$
  with items as (select * from public.admin_interest_items(p_days)),
  who as (select distinct actor from items where kind = p_kind and key = p_key)
  select kind, key, label, hits, people from (
    select i.kind, i.key, max(i.label) as label, count(*) as hits, count(distinct i.actor) as people,
           row_number() over (partition by i.kind order by count(distinct i.actor) desc, count(*) desc, i.key) as rn
    from items i join who w on w.actor = i.actor
    where not (i.kind = p_kind and i.key = p_key)
    group by i.kind, i.key
  ) t
  where rn <= 8 and (kind <> 'search' or people >= 2)
  order by people desc, hits desc;
$$;

revoke all on function public.admin_interest_items(int) from public, anon, authenticated;
revoke all on function public.admin_interest_keywords(int) from public, anon, authenticated;
revoke all on function public.admin_interest_related(int, text, text) from public, anon, authenticated;
grant execute on function public.admin_interest_items(int) to service_role;
grant execute on function public.admin_interest_keywords(int) to service_role;
grant execute on function public.admin_interest_related(int, text, text) to service_role;
