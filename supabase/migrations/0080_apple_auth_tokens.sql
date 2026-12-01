-- 0080_apple_auth_tokens.sql
-- 애플 로그인 회원의 refresh_token. 회원 탈퇴 때 애플에 "연결 해제"(토큰 철회, /auth/revoke)를 하려면 필요하다
-- (앱스토어 심사 5.1.1(v)). 웹(Services ID)과 앱(번들 ID)은 client_id 가 달라 회원 · client_id 마다 한 줄씩 둔다.
-- 서버(service role)만 읽고 쓴다 — RLS 를 켜고 정책은 두지 않고, 공개 역할 권한도 걷는다. 다시 실행해도 안전하게.

create table if not exists public.apple_auth_tokens (
  user_id uuid not null references public.profiles (id) on delete cascade,
  client_id text not null,
  refresh_token text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, client_id)
);

-- 처음 만든 판(user_id 하나만 기본키)에서 바꾼다. 비어 있을 때만 다시 만든다.
do $$
begin
  if (select count(*) from information_schema.key_column_usage
      where table_schema = 'public' and table_name = 'apple_auth_tokens' and constraint_name = 'apple_auth_tokens_pkey') = 1
     and not exists (select 1 from public.apple_auth_tokens) then
    alter table public.apple_auth_tokens drop constraint apple_auth_tokens_pkey;
    alter table public.apple_auth_tokens add primary key (user_id, client_id);
  end if;
end $$;

alter table public.apple_auth_tokens enable row level security;
revoke all on table public.apple_auth_tokens from anon, authenticated;

comment on table public.apple_auth_tokens is
  '애플 로그인 refresh_token(탈퇴 시 /auth/revoke 용). client_id: 웹 kr.co.job24.baro.web / 앱 kr.co.job24.baro.';
