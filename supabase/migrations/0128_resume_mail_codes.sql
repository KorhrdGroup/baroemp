-- 이력서 "내 메일로 보내기" 받을 메일 확인 번호 (2026-12-11)
-- 가입 메일이 없는(소셜 · 휴대폰) 회원이 받을 메일을 적으면 6자리 번호를 보내고, 맞게 넣으면 auth app_metadata.mail_email 에 남긴다.
-- 회원마다 한 줄(가장 최근 요청). 번호는 원문이 아니라 HMAC 으로만 남긴다. 서비스 키로만 읽고 쓴다(RLS 켜고 정책 없음). 재실행 안전.
create table if not exists public.resume_mail_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.resume_mail_codes enable row level security;
