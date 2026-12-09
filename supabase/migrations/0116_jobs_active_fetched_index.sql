-- 0116_jobs_active_fetched_index.sql
-- 끝난 공고 끄기(JobRepository.deactivateStale → job-stale-deactivation.ts)의 "끌 대상 첫 쪽" 조회용 부분 색인.
--
-- 조회: external_source = ? AND is_active AND fetched_at < ? ORDER BY fetched_at LIMIT 1000
-- 지금은 (external_source, fetched_at) 색인을 오래된 쪽부터 훑으며 is_active 를 행마다 확인한다. 이미 꺼진 옛 공고가
-- 앞쪽에 14.3만 건(매일 늘어난다) 쌓여 있어 첫 쪽을 찾기까지 그걸 다 지나가야 하고, 언젠가 DB 제한 시간(8초)에 걸린다.
-- 게시 중(is_active) 공고만 담은 색인이면 꺼진 공고를 아예 안 보고 바로 첫 쪽을 읽는다(색인 크기도 게시 중 14.8만 건 분).
--
-- concurrently: jobs(29만 건)에 쓰기 잠금을 걸지 않고 만든다. 대신 트랜잭션 안에서는 실행할 수 없다 —
--   Supabase SQL 편집기 · MCP 에서 이 문장 하나만 따로 실행한다(다른 문장과 begin/commit 으로 묶지 말 것).
--   중간에 실패하면 INVALID 색인이 남을 수 있다: 그때는 drop index concurrently if exists public.idx_jobs_external_fetched_active; 뒤 다시 실행.
-- 다시 실행해도 안전하다(if not exists). 색인이 없을 때도 코드는 예전처럼 (external_source, fetched_at) 색인으로 동작한다.

create index concurrently if not exists idx_jobs_external_fetched_active
  on public.jobs (external_source, fetched_at)
  where is_active;
