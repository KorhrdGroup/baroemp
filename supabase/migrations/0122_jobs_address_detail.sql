-- 0122: 사장님 공고 근무지 상세 주소(동 · 호수 · 층 · 건물 안 위치). 12/10
-- 주소 검색으로 고른 도로명 주소(address)는 그대로 두고 상세만 따로 둔다:
--  - 좌표(geocode)와 좌표 초기화 트리거(trg_jobs_reset_coords)는 address 만 본다 → 상세를 바꿔도 지도 핀이 흔들리지 않는다.
--  - 수집 공고는 쓰지 않는다(비어 있음).
-- 값 없는 칸 추가라 표 전체를 다시 쓰지 않는다. 잠금을 5초 안에 못 잡으면 실패하고 되돌린다(다시 돌리면 된다).
-- 다시 실행해도 안전하게 썼다.

set local lock_timeout = '5s';

alter table public.jobs add column if not exists address_detail text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jobs_address_detail_len') then
    alter table public.jobs add constraint jobs_address_detail_len
      check (address_detail is null or char_length(address_detail) <= 100) not valid;
  end if;
end $$;
