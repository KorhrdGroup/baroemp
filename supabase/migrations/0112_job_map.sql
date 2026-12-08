-- 0112: 일자리 지도 조회(카카오맵 화면, /jobs/map).
--
-- 지도에 보이는 네모(경도 · 위도 범위) 안의 공고를 두 가지로 준다.
--  1. job_map_groups: 네모를 p_cell(도) 크기 칸으로 나눠 칸마다 공고 수와 평균 자리.
--     멀리서 볼 때 "○건" 묶음, 가까이서는 칸이 작아져 공고 하나(job)까지 내려온다.
--     전국을 봐도 DB 가 세어 칸 수백 개만 보내므로 8.5만 건이어도 가볍다.
--  2. job_map_list: 같은 네모 안 공고를 지도 가운데에서 가까운 순으로(아래 판 목록), 전체 건수와 함께.
-- 거르는 조건(p_filter)은 일자리 목록 검색 함수(search_jobs_keyword, 0077)와 같은 모양 · 같은 뜻이다:
--   keyword(PGroonga &@) · category_prefixes(직종 코드 앞자리) · beginner_only · closing_within_days.
--   지역(region · sigungus)은 지도에서는 보이는 네모가 대신하므로 보지 않는다.
-- 지금 보이는 공고만(is_active · published · 마감 전) — 목록 화면과 같은 기준.
-- 서버(service_role)만 부른다. 다시 실행해도 안전하게 썼다.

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
             'salary_type', j.salary_type, 'salary_min', j.salary_min, 'salary_max', j.salary_max, 'salary_text', j.salary_text)
             from public.jobs j where j.id = g.one_id)
         end as job
    from grp g;
  $q$, v_from, v_kw)
  using p_filter, p_min_lng, p_min_lat, p_max_lng, p_max_lat, p_cell;
end;
$fn$;

create or replace function public.job_map_list(
  p_filter jsonb,
  p_min_lng double precision,
  p_min_lat double precision,
  p_max_lng double precision,
  p_max_lat double precision,
  p_center_lng double precision,
  p_center_lat double precision,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (job jsonb, distance_m integer, total_count bigint)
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
    v_from := 'public.jobs j join public.jobs_keyword k on k.id = j.id';
    v_kw := format('and (k.title &@ %1$L or k.company_name &@ %1$L or k.description &@ %1$L)', v_keyword);
  end if;

  return query execute format($q$
  with flt as (
    select
      coalesce((select array_agg(x || '%%') from jsonb_array_elements_text(coalesce($1->'category_prefixes', '[]'::jsonb)) x), '{}'::text[]) as category_patterns,
      coalesce(($1->>'beginner_only')::boolean, false) as beginner_only,
      ($1->>'closing_within_days')::int as closing_within_days,
      cos(radians($7)) as kx
  ),
  page as (
    select j.id,
           -- 짧은 거리라 평면으로 어림한다(위도 1도 ≈ 111.32km, 경도는 cos(위도)배).
           (111320 * sqrt(power((j.lng - $6) * flt.kx, 2) + power(j.lat - $7, 2)))::int as distance_m,
           count(*) over () as total_count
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
     order by 2, j.id
     limit greatest(1, least($8, 50)) offset greatest($9, 0)
  )
  select jsonb_build_object(
           'id', j.id, 'title', j.title, 'company_name', j.company_name, 'job_category', j.job_category,
           'salary_type', j.salary_type, 'salary_min', j.salary_min, 'salary_max', j.salary_max, 'salary_text', j.salary_text,
           'work_type', j.work_type, 'region_sigungu', j.region_sigungu, 'address', j.address,
           'apply_deadline', j.apply_deadline, 'lat', j.lat, 'lng', j.lng) as job,
         page.distance_m, page.total_count
    from page
    join public.jobs j on j.id = page.id
   order by page.distance_m, page.id;
  $q$, v_from, v_kw)
  using p_filter, p_min_lng, p_min_lat, p_max_lng, p_max_lat, p_center_lng, p_center_lat, p_limit, p_offset;
end;
$fn$;

revoke all on function public.job_map_groups(jsonb, double precision, double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function public.job_map_list(jsonb, double precision, double precision, double precision, double precision, double precision, double precision, integer, integer) from public, anon, authenticated;
grant execute on function public.job_map_groups(jsonb, double precision, double precision, double precision, double precision, double precision) to service_role;
grant execute on function public.job_map_list(jsonb, double precision, double precision, double precision, double precision, double precision, double precision, integer, integer) to service_role;
