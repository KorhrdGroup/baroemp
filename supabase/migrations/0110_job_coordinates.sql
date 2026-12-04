-- 0110: 공고 좌표(위도 · 경도) — 일자리 지도(카카오맵)용.
--
-- 공고에는 근무지 주소(jobs.address)만 있어, 카카오 주소 검색 API 로 좌표를 구해 넣는다.
-- 같은 주소의 공고가 많아(마감 전 8.5만 건 · 주소 6.5만 개) 주소마다 한 번만 묻고 job_geocodes 에 남긴다.
--  1. job_geocodes: 주소 → 좌표 캐시.
--     ok(찾음) · not_found(못 찾음, 30일 뒤 다시 물음) · error(카카오 오류, 하루 뒤 다시 물음)
--  2. jobs.lat / jobs.lng: 지도 조회용. 캐시에서 채운다(fill_job_coords_from_cache).
--     공고 주소가 바뀌면 트리거가 좌표를 비워 다음 실행 때 새 주소로 다시 채운다.
--  3. pending_geocode_addresses: 아직 묻지 않은 주소(지금 보이는 공고만, 공고 많은 주소 먼저).
--  4. job_geocode_lease: 크론과 로컬 스크립트가 동시에 돌아 같은 주소를 두 번 묻지 않게 하는 자리 맡기.
-- "지금 보이는 공고" = 화면 목록과 같은 조건(is_active · published · 마감 전).
-- 표 · 함수는 서버(service_role)만 쓴다. 다시 실행해도 안전하게 썼다.

create table if not exists public.job_geocodes (
  address text primary key,
  lat double precision,
  lng double precision,
  status text not null check (status in ('ok', 'not_found', 'error')),
  -- 카카오가 무엇으로 맞췄는지(ROAD_ADDR · REGION_ADDR 등). REGION 이면 구 · 동 중심점이라 지도에서 거를 수 있다.
  match_type text,
  geocoded_at timestamptz not null default now()
);

alter table public.job_geocodes enable row level security;
revoke all on public.job_geocodes from anon, authenticated;

create table if not exists public.job_geocode_lease (
  id smallint primary key check (id = 1),
  token uuid,
  locked_until timestamptz not null default now()
);

alter table public.job_geocode_lease enable row level security;
revoke all on public.job_geocode_lease from anon, authenticated;

alter table public.jobs add column if not exists lat double precision;
alter table public.jobs add column if not exists lng double precision;

-- 지도에서 "지금 보이는 네모 안 공고"를 찾을 때 쓴다.
create index if not exists jobs_lng_lat_idx on public.jobs (lng, lat) where lat is not null;

-- 공고 주소가 바뀌면 옛 좌표를 비운다(다음 실행 때 캐시나 카카오에서 새 주소로 채움).
create or replace function public.jobs_reset_coords_on_address_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.lat := null;
  new.lng := null;
  return new;
end;
$$;

drop trigger if exists trg_jobs_reset_coords on public.jobs;
create trigger trg_jobs_reset_coords
  before update of address on public.jobs
  for each row
  when (old.address is distinct from new.address)
  execute function public.jobs_reset_coords_on_address_change();

-- 캐시에 있는 좌표로 아직 좌표 없는 "지금 보이는" 공고를 채운다. 채운 공고 수를 돌려준다.
-- 마감된 공고까지 채우면 쓰기만 두 배로 늘어 지금 보이는 공고만 채운다.
create or replace function public.fill_job_coords_from_cache()
returns integer
language sql
set search_path = public
as $$
  with upd as (
    update public.jobs j
       set lat = g.lat, lng = g.lng
      from public.job_geocodes g
     where j.lat is null
       and j.is_active
       and j.status = 'published'
       and (j.apply_deadline is null or j.apply_deadline >= (now() at time zone 'Asia/Seoul')::date)
       and g.address = j.address
       and g.status = 'ok'
    returning 1
  )
  select count(*)::int from upd;
$$;

-- 아직 좌표를 묻지 않은 주소. 지금 보이는 공고만, 공고가 많이 걸린 주소부터.
-- 못 찾은 주소는 30일, 카카오 오류였던 주소는 하루 지나면 다시 묻는다.
create or replace function public.pending_geocode_addresses(p_limit integer default 500)
returns table (address text, jobs integer)
language sql
stable
set search_path = public
as $$
  select j.address, count(*)::int as jobs
    from public.jobs j
   where j.lat is null
     and coalesce(j.address, '') <> ''
     and j.is_active
     and j.status = 'published'
     and (j.apply_deadline is null or j.apply_deadline >= (now() at time zone 'Asia/Seoul')::date)
     and not exists (
       select 1 from public.job_geocodes g
        where g.address = j.address
          and not (g.status = 'error' and g.geocoded_at < now() - interval '1 day')
          and not (g.status = 'not_found' and g.geocoded_at < now() - interval '30 days')
     )
   group by j.address
   order by count(*) desc, j.address
   limit greatest(1, least(p_limit, 5000));
$$;

-- 남은 주소 수(진행 확인용). 조건은 위와 같다.
create or replace function public.count_pending_geocode_addresses()
returns integer
language sql
stable
set search_path = public
as $$
  select count(distinct j.address)::int
    from public.jobs j
   where j.lat is null
     and coalesce(j.address, '') <> ''
     and j.is_active
     and j.status = 'published'
     and (j.apply_deadline is null or j.apply_deadline >= (now() at time zone 'Asia/Seoul')::date)
     and not exists (
       select 1 from public.job_geocodes g
        where g.address = j.address
          and not (g.status = 'error' and g.geocoded_at < now() - interval '1 day')
          and not (g.status = 'not_found' and g.geocoded_at < now() - interval '30 days')
     );
$$;

-- 자리 맡기: 비어 있으면(또는 앞 실행이 죽어 기한이 지났으면) 맡고 표를 돌려준다. 누가 쓰고 있으면 null.
create or replace function public.claim_geocode_lease(p_seconds integer default 300)
returns uuid
language sql
set search_path = public
as $$
  insert into public.job_geocode_lease as l (id, token, locked_until)
  values (1, gen_random_uuid(), now() + make_interval(secs => greatest(30, least(p_seconds, 900))))
  on conflict (id) do update
     set token = excluded.token, locked_until = excluded.locked_until
   where l.locked_until < now()
  returning token;
$$;

-- 자리 비우기(자기가 맡은 표일 때만).
create or replace function public.release_geocode_lease(p_token uuid)
returns void
language sql
set search_path = public
as $$
  update public.job_geocode_lease set locked_until = now() where id = 1 and token = p_token;
$$;

revoke all on function public.fill_job_coords_from_cache() from public, anon, authenticated;
revoke all on function public.pending_geocode_addresses(integer) from public, anon, authenticated;
revoke all on function public.count_pending_geocode_addresses() from public, anon, authenticated;
revoke all on function public.claim_geocode_lease(integer) from public, anon, authenticated;
revoke all on function public.release_geocode_lease(uuid) from public, anon, authenticated;
grant execute on function public.fill_job_coords_from_cache() to service_role;
grant execute on function public.pending_geocode_addresses(integer) to service_role;
grant execute on function public.count_pending_geocode_addresses() to service_role;
grant execute on function public.claim_geocode_lease(integer) to service_role;
grant execute on function public.release_geocode_lease(uuid) to service_role;
