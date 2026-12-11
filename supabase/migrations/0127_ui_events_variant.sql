-- 0127_ui_events_variant.sql
-- 화면 · 누름 기록(ui_events)에 A/B 테스트 그룹을 남긴다. 예: 'home:a', 'home:b', 'home:b-preview'(미리보기, 결과에서 뺀다).
-- /api/track 이 정해진 모양만 넣는다(src/lib/experiments/home-ab.ts). 이 열이 없을 때도 기록은 그룹 없이 남는다.
-- 다시 실행해도 안전하게 작성한다.

alter table public.ui_events add column if not exists variant text;

create index if not exists ui_events_variant_time_idx on public.ui_events (variant, occurred_at desc) where variant is not null;

comment on column public.ui_events.variant is
  'A/B 테스트 그룹. home:a | home:b (앱 홈), -preview 가 붙으면 ?ab= 미리보기(결과에서 뺀다).';

-- 결과 보기 예(앱 홈 A/B, 회원 · 비회원 각 한 명씩 셈):
--   select variant,
--          count(distinct coalesce(user_id::text, anonymous_id)) filter (where event_type = 'screen_viewed' and path = '/') as home_visitors,
--          count(distinct coalesce(user_id::text, anonymous_id)) filter (where event_type = 'ui_clicked' and path = '/') as home_clickers,
--          count(distinct coalesce(user_id::text, anonymous_id)) filter (where event_type = 'screen_viewed' and path like '/jobs/%') as job_viewers
--   from public.ui_events
--   where variant in ('home:a', 'home:b') and occurred_at >= '<테스트 시작일>'
--   group by variant;
-- 롤백: drop index if exists public.ui_events_variant_time_idx; alter table public.ui_events drop column if exists variant;
