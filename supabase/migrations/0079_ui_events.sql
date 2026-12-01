-- 0079_ui_events.sql
-- 화면 이동 · 버튼 누름 · 알림 열기 기록(웹 · 앱). activity_events 와 따로 둔다:
-- 양이 많아 activity_events 의 "최근 N건"을 쓰는 점수 · 관심 · 통계 계산을 밀어내지 않게.
-- 쓰기 · 읽기는 서버(service role)만 한다 — RLS 를 켜고 정책은 두지 않는다.
-- 다시 실행해도 안전하게 작성한다.

create table if not exists public.ui_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  anonymous_id text,
  event_type text not null check (event_type in ('screen_viewed', 'ui_clicked', 'push_opened')),
  path text,
  from_path text,
  target text,
  label text,
  zone text,
  source text not null default 'web',
  occurred_at timestamptz not null default now()
);

create index if not exists ui_events_user_time_idx on public.ui_events (user_id, occurred_at desc) where user_id is not null;
create index if not exists ui_events_anon_idx on public.ui_events (anonymous_id) where anonymous_id is not null;
create index if not exists ui_events_time_idx on public.ui_events (occurred_at desc);

alter table public.ui_events enable row level security;

comment on table public.ui_events is
  '화면 이동(screen_viewed) · 버튼 누름(ui_clicked) · 알림 열기(push_opened). source: web | app_ios | app_android. /api/track 이 쓴다.';
