-- 앱 푸시 알림(FCM)을 받을 기기 목록 (2026-11-30)
-- 앱(아이폰 · 안드로이드)이 켜질 때마다 FCM 토큰을 /api/push/register 로 보내 여기에 넣는다.
-- 로그인 전에도 저장하고(user_id 비움), 로그인한 채로 다시 보내면 회원과 이어 붙인다.
-- 서버(서비스 키)만 읽고 쓴다. 회원 화면에서 직접 읽을 일이 없어 RLS 정책은 두지 않는다(=클라이언트 접근 불가).
-- 다시 돌려도 안전하게 작성.

create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  app_version text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id) where user_id is not null;

alter table public.push_tokens enable row level security;

comment on table public.push_tokens is '앱 푸시(FCM) 토큰. 서버 전용(서비스 키). 앱이 켜질 때마다 last_seen_at 갱신, FCM 이 무효라고 답한 토큰은 지운다.';
