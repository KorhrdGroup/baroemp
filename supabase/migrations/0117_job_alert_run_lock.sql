-- 0117_job_alert_run_lock.sql (다시 실행해도 안전)
-- 공고 알림 크론(runDailyJobAlerts)의 하루 실행 잠금. 12/9 점검 리뷰.
--
-- 두 실행이 겹치면(크론 재시도 · 관리자 수동 실행) 둘 다 같은 회원 · 같은 공고를 골라 두 번 보내고,
-- 늦은 쪽 결과 기록이 sent 유니크(job_alert_logs_user_job_sent_uq)에 걸려 실행이 멈췄다.
-- 이제 시작할 때 오늘(한국 날짜) 줄을 넣어 잠금을 잡는다(코드: src/services/job-alert-run.ts acquireJobAlertRunLock).
--  - 이미 있고 10분 안에 시작한 실행이면 이번 실행은 건너뛴다.
--  - 10분이 넘었으면 죽은 실행으로 보고 조건부 update(started_at < 10분 전)로 가져온다.
--  - 실행이 끝나면 자기 줄(run_id)을 지운다 → 같은 날 다시 돌려도(끊긴 뒤 이어 보내기) 바로 잡힌다.
-- 표가 없으면 코드는 잠금 없이 예전처럼 돈다(경고 로그만) — 이 마이그레이션을 늦게 적용해도 크론이 멈추지 않는다.
--
-- 서버(service_role)만 쓴다: RLS 를 켜고 정책은 두지 않는다(anon · authenticated 는 읽기 · 쓰기 모두 막힘).

create table if not exists public.job_alert_run_locks (
  kst_date date primary key,
  started_at timestamptz not null default now(),
  run_id text
);

alter table public.job_alert_run_locks enable row level security;

comment on table public.job_alert_run_locks is '공고 알림 크론 하루 실행 잠금(0117). 서버 전용 — 정책 없음.';
