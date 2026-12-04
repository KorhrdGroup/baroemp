-- 0111: 공고 좌표 채우기를 나눠서(0110 보완).
--
-- jobs 는 검색 인덱스(pgroonga 등)가 많아 한 행 고치는 데 약 4ms 가 든다.
-- 0110 의 fill_job_coords_from_cache() 는 한 번에 다 채워, 공고 2,000건쯤이면 서버(API) 제한 8초를 넘겨 멈췄다(12/4 첫 전량 채우기).
-- 한 번에 p_limit 건(기본 300건 ≈ 1~2초)만 채우고, 부르는 쪽이 채운 수가 p_limit 보다 적어질 때까지 되풀이한다.
-- 다시 실행해도 안전하게 썼다.

drop function if exists public.fill_job_coords_from_cache();

create or replace function public.fill_job_coords_from_cache(p_limit integer default 300)
returns integer
language sql
set search_path = public
as $$
  with target as (
    select j.id, g.lat, g.lng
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
    returning 1
  )
  select count(*)::int from upd;
$$;

revoke all on function public.fill_job_coords_from_cache(integer) from public, anon, authenticated;
grant execute on function public.fill_job_coords_from_cache(integer) to service_role;
