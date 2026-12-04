-- 0097_lead_grade_history.sql
-- 상담 가능성 등급(leads.grade A~D)이 바뀔 때마다 한 줄씩 남긴다.
-- 통계 > 영업 탭 "상담 가능성 등급" 카드가 "이번 기간 올라간/내려간 사람"을 센다.
-- 다시 실행해도 안전하게 작성했다.

create table if not exists public.lead_grade_history (
  id bigint generated always as identity primary key,
  lead_id uuid not null,
  user_id uuid,
  from_grade text,
  to_grade text not null,
  changed_at timestamptz not null default now()
);
create index if not exists lead_grade_history_changed_idx on public.lead_grade_history (changed_at desc);

alter table public.lead_grade_history enable row level security;
revoke all on public.lead_grade_history from anon, authenticated;
grant select, insert on public.lead_grade_history to service_role;

create or replace function public.leads_record_grade()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or old.grade is distinct from new.grade then
    insert into public.lead_grade_history (lead_id, user_id, from_grade, to_grade)
    values (new.id, new.user_id, case when tg_op = 'UPDATE' then old.grade end, new.grade);
  end if;
  return new;
end $$;
revoke all on function public.leads_record_grade() from public, anon, authenticated;

drop trigger if exists leads_grade_history on public.leads;
create trigger leads_grade_history
  after insert or update of grade on public.leads
  for each row execute function public.leads_record_grade();

/*
  등급별 지금 인원 + 기간 안 이동. 순서 A > B > C > D 라 문자가 작을수록 높다.
  위로 = to_grade < from_grade. 이동 수는 바뀐 뒤 등급(to_grade) 행에 담는다.
  관리자 계정은 뺀다(회원 USER 만).
*/
create or replace function public.admin_stats_lead_grades(p_since timestamptz, p_until timestamptz)
returns table (grade text, current_count bigint, moved_up bigint, moved_down bigint)
language sql stable security definer set search_path = public as $$
  with g(grade) as (values ('A'), ('B'), ('C'), ('D')),
  cur as (
    select l.grade, count(*) as n
    from public.leads l join public.profiles p on p.id = l.user_id
    where p.role = 'USER'
    group by l.grade
  ),
  moves as (
    select h.to_grade as grade,
      count(*) filter (where h.from_grade is not null and h.to_grade < h.from_grade) as up,
      count(*) filter (where h.from_grade is not null and h.to_grade > h.from_grade) as down
    from public.lead_grade_history h join public.profiles p on p.id = h.user_id
    where p.role = 'USER' and h.changed_at >= p_since and h.changed_at < p_until
    group by h.to_grade
  )
  select g.grade, coalesce(cur.n, 0), coalesce(moves.up, 0), coalesce(moves.down, 0)
  from g left join cur on cur.grade = g.grade left join moves on moves.grade = g.grade
  order by g.grade;
$$;
revoke all on function public.admin_stats_lead_grades(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_stats_lead_grades(timestamptz, timestamptz) to service_role;
