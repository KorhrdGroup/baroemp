-- 관리자 엑셀 내보내기 기록(2026-12-04 이사님 요청 10번: "엑셀 내보내기는 권한과 기록 남기기").
-- 누가 · 언제 · 무엇을(대상 · 기간 · 몇 줄) 내려받았는지 남긴다. 실패한 시도도 남긴다.
-- 서버(service role)만 쓰고 읽는다 → RLS 를 켜고 정책은 두지 않는다(로그인한 회원 · 비로그인은 못 봄).
-- 다시 실행해도 안전하다.

create table if not exists public.admin_export_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  -- 관리자 계정이 지워져도 누가 받았는지 남도록 당시 이메일 · 이름을 함께 적는다.
  admin_email text,
  admin_name text,
  domain text not null,
  days integer,
  row_count integer,
  ok boolean not null default true,
  error text,
  created_at timestamptz not null default now()
);

comment on table public.admin_export_logs is '관리자 엑셀 내보내기 기록(누가 · 언제 · 무엇을). 서버만 접근.';

create index if not exists admin_export_logs_created_at_idx on public.admin_export_logs (created_at desc);

alter table public.admin_export_logs enable row level security;
