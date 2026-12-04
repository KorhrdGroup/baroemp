-- 0109_sales_products_and_member_notes.sql (다시 실행해도 안전)
-- 2026-12-04 이사님 요청
--  ■ 상품 중심: "규칙을 코드에 고정하지 말고, 어드민에서 상품을 등록하면(연결 직업, 필요 학력, 보유 자격 조건, 기간, 가격, 국비 여부)
--    회원 조건과 맞춰 자동으로 추천되게" → sales_products
--  ■ 12번: 회원 상세에 관리자 메모(회원별, 작성자 · 날짜 남게) → admin_member_notes
-- 둘 다 서버(service_role)만 읽고 쓴다(RLS 켜고 정책 없음).

-- ───────── 권할 상품 ─────────
create table if not exists public.sales_products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 60),
  -- 영업 화면에 한 줄로 보이는 설명
  summary text not null default '',
  -- 이 상품으로 갈 수 있는 직업(occupations.name 과 같은 이름). 회원의 1순위 추천 직업이 여기 있으면 대상.
  linked_occupations text[] not null default '{}',
  -- 필요 학력: none(무관) · high_school(고졸 이상) · associate(전문학사 이상) · bachelor(학사 이상)
  min_education text not null default 'none'
    check (min_education in ('none', 'high_school', 'associate', 'bachelor')),
  -- 이 자격을 모두 가진 회원만 대상(예: 1급 과정이면 2급 필요). 비우면 조건 없음.
  required_qualifications text[] not null default '{}',
  -- 이 자격 중 하나라도 이미 있으면 대상 아님(이미 딴 사람에게 다시 권하지 않게).
  excluded_qualifications text[] not null default '{}',
  -- 기존 수강생만 대상(예: 실습). 수강생 여부는 한평생 오피스 연동 뒤 채워진다 → 그 전에는 이 상품으로 분류되는 회원이 없다.
  requires_existing_student boolean not null default false,
  duration_note text not null default '',
  price_note text not null default '',
  -- 국비 지원: yes(가능) · no(불가) · partial(일부 · 조건부) · unknown(확인 필요)
  funding text not null default 'unknown' check (funding in ('yes', 'no', 'partial', 'unknown')),
  funding_note text not null default '',
  -- 여러 상품에 해당하면 숫자가 작은 것을 먼저 권한다.
  sort_order integer not null default 100,
  active boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.sales_products is '영업에서 권할 상품. 회원 조건(1순위 직업 · 학력 · 보유 자격)과 맞춰 자동 추천. 관리자 > 권할 상품에서 등록.';

drop trigger if exists trg_sales_products_updated_at on public.sales_products;
create trigger trg_sales_products_updated_at
  before update on public.sales_products
  for each row execute function public.set_updated_at();

alter table public.sales_products enable row level security;
revoke all on table public.sales_products from public, anon, authenticated;
grant all on table public.sales_products to service_role;

-- 처음 두 상품(이사님: "우선 사회복지사 2급과 실습 두 가지만"). 이미 있으면 건드리지 않는다(관리자가 고친 값을 덮지 않게).
-- 근거: 사회복지사업법 시행규칙 별표 1(2020년 이후 입학자: 필수 10 · 선택 7 = 17과목, 현장실습 기관실습 160시간 + 세미나 15회),
--       2급은 국가시험 없이 전문학사 이상 학위 + 교과목 이수로 취득(고졸은 학점은행제로 학위를 함께 준비).
insert into public.sales_products
  (name, summary, linked_occupations, min_education, excluded_qualifications, requires_existing_student,
   duration_note, price_note, funding, funding_note, sort_order)
values
  ('사회복지사 2급',
   '학점은행제로 사회복지 17과목(필수 10 · 선택 7) + 현장실습 160시간, 전문학사 이상 학위와 함께 취득',
   array['사회복지사', '요양원 사회복지사', '재가복지센터 사회복지사', '주야간보호센터 사회복지사', '지역아동센터 생활복지사', '복지행정'],
   'high_school',
   array['사회복지사 2급', '사회복지사 1급'],
   false,
   '교육원별 상이 (보통 고졸 1년 6개월~2년, 전문학사 이상 약 1년)',
   '교육원별 상이',
   'unknown',
   '학점은행제 과정은 국민내일배움카드 훈련과정과 따로 운영됨 → 교육원에 확인 필요. 평생교육이용권(바우처)은 등록 평생교육기관 수강료에 쓸 수 있음',
   10),
  ('사회복지현장실습',
   '사회복지사 2급 필수 과목. 선수 과목 이수 뒤 협회 선정 실습기관에서 160시간 + 실습세미나 15회',
   array['사회복지사', '요양원 사회복지사', '재가복지센터 사회복지사', '주야간보호센터 사회복지사', '지역아동센터 생활복지사', '복지행정'],
   'high_school',
   array['사회복지사 2급', '사회복지사 1급'],
   true,
   '한 학기(실습기관 160시간, 하루 4~8시간)',
   '교육원별 상이',
   'unknown',
   '학점은행제 과목이라 국비(내일배움카드) 대상 여부는 교육원 확인 필요',
   20)
on conflict (name) do nothing;

-- ───────── 관리자 메모(12번) ─────────
create table if not exists public.admin_member_notes (
  id uuid primary key default gen_random_uuid(),
  -- 회원이 탈퇴하면 메모도 지운다(회원에 대한 기록이라 개인정보로 본다).
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  -- 작성자 계정이 지워져도 누가 썼는지 남도록 당시 이름을 함께 적는다.
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null default '',
  created_at timestamptz not null default now()
);

comment on table public.admin_member_notes is '관리자가 회원 상세에 남기는 메모(작성자 · 날짜). 서버만 접근.';

create index if not exists admin_member_notes_user_idx on public.admin_member_notes (user_id, created_at desc);

alter table public.admin_member_notes enable row level security;
revoke all on table public.admin_member_notes from public, anon, authenticated;
grant all on table public.admin_member_notes to service_role;
