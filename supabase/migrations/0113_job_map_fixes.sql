-- 0113: 일자리 지도 · 좌표 채우기 보완(0111 · 0112 리뷰 반영, 12/4).
--
-- 1. job_map_groups: 공고 하나짜리 칸의 job 에 마감일 · 시군구 · 주소 · 근무 형태 · 좌표를 더한다.
--    핀을 눌러 아래 판에 그 공고 한 장을 보일 때 마감일이 없어 "상시"로, 시군구 · 거리가 비어 보였다.
-- 2. fill_job_coords_from_cache: 고를 때의 주소를 함께 들고 가서, 고친 순간에도 주소가 같고 좌표가 비어 있을 때만 쓴다.
--    고르는 사이 공고 동기화가 주소를 바꾸면(트리거가 좌표를 비움) 옛 주소 좌표가 새 주소 공고에 들어갈 수 있었다.
-- 둘 다 create or replace 라 다시 실행해도 안전하다. 권한은 0111 · 0112 그대로 다시 건다.

create or replace function public.job_map_groups(
  p_filter jsonb,
  p_min_lng double precision,
  p_min_lat double precision,
  p_max_lng double precision,
  p_max_lat double precision,
  p_cell double precision
)
returns table (lat double precision, lng double precision, cnt integer, job jsonb)
language plpgsql
stable
set search_path = public, extensions
as $fn$
declare
  v_keyword text := nullif(trim(p_filter->>'keyword'), '');
  v_from text := 'public.jobs j';
  v_kw text := '';
begin
  if v_keyword is not null then
    -- 좁은 키워드 표를 그냥 이어 붙이고(join) &@ 는 조건으로 둔다.
    -- 0077 처럼 "j.id in (…)" 로 두면 DB 가 키워드 건수를 수백 건으로 얕잡아, 네모 안 공고마다 키워드 검색을
    -- 통째로 다시 돌려 15~23초가 걸렸다(12/4 실측). join 이면 DB 가 "네모 먼저 → 공고마다 키워드 확인"(동네)과
    -- "키워드 먼저 → 네모 확인"(전국) 중 싼 쪽을 고른다.
    v_from := 'public.jobs j join public.jobs_keyword k on k.id = j.id';
    v_kw := format('and (k.title &@ %1$L or k.company_name &@ %1$L or k.description &@ %1$L)', v_keyword);
  end if;

  return query execute format($q$
  with flt as (
    select
      coalesce((select array_agg(x || '%%') from jsonb_array_elements_text(coalesce($1->'category_prefixes', '[]'::jsonb)) x), '{}'::text[]) as category_patterns,
      coalesce(($1->>'beginner_only')::boolean, false) as beginner_only,
      ($1->>'closing_within_days')::int as closing_within_days,
      greatest($6, 0.00001) as cell
  ),
  hit as (
    select j.id, j.lat, j.lng, floor(j.lng / flt.cell) as gx, floor(j.lat / flt.cell) as gy
      from %s, flt
     where j.lat is not null
       and j.lng between $2 and $4
       and j.lat between $3 and $5
       and j.is_active and j.status = 'published'
       and (j.apply_deadline is null
            or j.apply_deadline >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'))
       and (cardinality(flt.category_patterns) = 0 or j.job_category like any (flt.category_patterns))
       and (not flt.beginner_only or j.is_beginner_friendly)
       and (flt.closing_within_days is null
            or (j.apply_deadline is not null
                and j.apply_deadline >= now()
                and j.apply_deadline <= now() + make_interval(days => flt.closing_within_days)))
       %s
  ),
  grp as (
    select avg(h.lat) as lat, avg(h.lng) as lng, count(*)::int as cnt, min(h.id::text)::uuid as one_id
      from hit h
     group by h.gx, h.gy
     order by count(*) desc
     limit 3000
  )
  select g.lat, g.lng, g.cnt,
         case when g.cnt = 1 then (
           select jsonb_build_object(
             'id', j.id, 'title', j.title, 'company_name', j.company_name, 'job_category', j.job_category,
             'salary_type', j.salary_type, 'salary_min', j.salary_min, 'salary_max', j.salary_max, 'salary_text', j.salary_text,
             'work_type', j.work_type, 'region_sigungu', j.region_sigungu, 'address', j.address,
             'apply_deadline', j.apply_deadline, 'lat', j.lat, 'lng', j.lng)
             from public.jobs j where j.id = g.one_id)
         end as job
    from grp g;
  $q$, v_from, v_kw)
  using p_filter, p_min_lng, p_min_lat, p_max_lng, p_max_lat, p_cell;
end;
$fn$;

revoke all on function public.job_map_groups(jsonb, double precision, double precision, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.job_map_groups(jsonb, double precision, double precision, double precision, double precision, double precision) to service_role;

create or replace function public.fill_job_coords_from_cache(p_limit integer default 300)
returns integer
language sql
set search_path = public
as $$
  with target as (
    select j.id, j.address, g.lat, g.lng
      from public.jobs j
      join public.job_geocodes g on g.address = j.address
     where j.lat is null
       and j.is_active
       and j.status = 'published'
       and (j.apply_deadline is null or j.apply_deadline >= (now() at time zone 'Asia/Seoul')::date)
       and g.status = 'ok'
     limit greatest(1, least(p_limit, 2000))
  ),
  upd as (
    update public.jobs j
       set lat = t.lat, lng = t.lng
      from target t
     where j.id = t.id
       and j.lat is null
       and j.address = t.address
    returning 1
  )
  select count(*)::int from upd;
$$;

revoke all on function public.fill_job_coords_from_cache(integer) from public, anon, authenticated;
grant execute on function public.fill_job_coords_from_cache(integer) to service_role;
