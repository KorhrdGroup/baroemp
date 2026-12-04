-- 테스트 계정 표시(2026-12-04 이사님 요청 11번).
-- 테스트 · 직원 · 관리자 계정은 지우지 않고 그대로 두되, 통계 · 영업 리드 · 업셀링 · 회원 여정 숫자에서는 뺀다.
--  - 직원 · 관리자는 이미 role 이 USER 가 아니라서 빠진다.
--  - 일반 회원(USER) 중 시험용으로 만든 계정은 관리자가 회원 상세에서 "테스트 계정"으로 표시한다(profiles.is_test).
--  - 회원 수를 세는 DB 함수는 모두 `role = 'USER'` 로 회원을 고른다 → 그 자리에 `and not is_test` 를 덧붙인다.
-- 앞으로 회원 수를 세는 함수를 새로 만들 때도 `role = 'USER' and not is_test` 를 쓴다.
-- 다시 실행해도 안전하다(열은 if not exists, 함수는 이미 덧붙인 곳을 건너뜀).

alter table public.profiles add column if not exists is_test boolean not null default false;
comment on column public.profiles.is_test is '테스트 계정 표시. true 면 통계 · 영업 리드 · 업셀링 숫자에서 뺀다(관리자가 회원 상세에서 켜고 끔).';

-- 누가 · 언제 테스트로 표시/해제했는지(실제 회원을 잘못 표시해 영업 리드에서 사라졌을 때 추적용).
alter table public.profiles add column if not exists is_test_changed_at timestamptz;
alter table public.profiles add column if not exists is_test_changed_by uuid;

-- 개발용 시드 계정(@baro.local)은 처음부터 테스트로 둔다.
update public.profiles set is_test = true where lower(coalesce(email, '')) like '%@baro.local' and not is_test;

-- 앞으로 생기는 @baro.local 계정(시험 스크립트가 만드는 계정)도 자동으로 테스트로.
create or replace function public.mark_seed_profile_as_test()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if lower(coalesce(new.email, '')) like '%@baro.local' then
    new.is_test := true;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_profiles_mark_seed_test on public.profiles;
create trigger trg_profiles_mark_seed_test
  before insert or update of email on public.profiles
  for each row execute function public.mark_seed_profile_as_test();

-- 회원을 `role = 'USER'` 로 고르는 public 함수 전부에 `and not is_test` 를 덧붙여 다시 만든다.
-- (p.role → p.is_test, 별칭 없는 role → is_test)
do $$
declare
  f record;
  def text;
  new_def text;
begin
  for f in
    select p.oid
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and pg_get_functiondef(p.oid) ~ 'role = ''USER'''
  loop
    def := pg_get_functiondef(f.oid);
    new_def := regexp_replace(def, '(\m[a-z_]+\.)?role = ''USER''(?! and not)', '\1role = ''USER'' and not \1is_test', 'g');
    if new_def <> def then
      execute new_def;
    end if;
  end loop;
end
$$;

-- 회원 수를 세면서 role 을 보지 않던 옛 통계 함수(통계 > 회원 구성 상세)도 같은 기준으로.
create or replace function public.admin_daily_signups(p_since timestamp with time zone)
returns table(day date, signup_count bigint)
language sql
stable security definer
set search_path to 'public'
as $function$
  select (created_at at time zone 'Asia/Seoul')::date, count(*)
  from public.profiles
  where created_at >= p_since and role = 'USER' and not is_test
  group by 1
  order by 1;
$function$;

create or replace function public.admin_member_composition()
returns table(dimension text, key text, member_count bigint)
language sql
stable security definer
set search_path to 'public'
as $function$
  select 'age_group', coalesce(c.age_group, ''), count(*)
  from public.career_profiles c
  join public.profiles p on p.id = c.user_id
  where p.role = 'USER' and not p.is_test
  group by 1, 2
  union all
  select 'employment_status', coalesce(c.employment_status, ''), count(*)
  from public.career_profiles c
  join public.profiles p on p.id = c.user_id
  where p.role = 'USER' and not p.is_test
  group by 1, 2;
$function$;
