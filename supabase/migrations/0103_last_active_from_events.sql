-- 회원의 "마지막 활동"(profiles.last_active_at)을 실제 활동 기록으로 채운다.
-- 지금까지는 이메일 로그인 때만 갱신돼(소셜 로그인 · 로그인 유지 중 사용은 빠짐) 대부분 비어 있었다.
-- 그래서 회원 관리 목록 · 업셀링 분류 · 활성회원 수 · 회원 상세가 모두 실제보다 적게/비어 보였다.
--  1) 활동 기록(activity_events) · 화면 기록(ui_events)이 쌓일 때 그 회원의 last_active_at 을 앞으로 당긴다.
--     화면 기록은 자주 쌓이므로, 이미 10분 안쪽 값이면 건너뛴다(같은 행을 계속 고쳐 쓰지 않게).
--  2) 지금까지 쌓인 기록으로 한 번 채운다.
-- 다시 실행해도 안전하다(함수 · 트리거는 바꿔 끼우고, 채우기는 더 늦은 값일 때만 바꾼다).
-- 기록 시각이 미래로 적혀 와도 지금 시각까지만 쓴다(미래 값이 박히면 이후 갱신이 멈추므로).

create or replace function public.touch_profile_last_active()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.user_id is not null then
    update public.profiles p
       set last_active_at = least(new.occurred_at, now())
     where p.id = new.user_id
       and (p.last_active_at is null or p.last_active_at < least(new.occurred_at, now()) - interval '10 minutes');
  end if;
  return null;
end;
$function$;

revoke all on function public.touch_profile_last_active() from public, anon, authenticated;

drop trigger if exists trg_activity_events_touch_last_active on public.activity_events;
create trigger trg_activity_events_touch_last_active
  after insert on public.activity_events
  for each row execute function public.touch_profile_last_active();

drop trigger if exists trg_ui_events_touch_last_active on public.ui_events;
create trigger trg_ui_events_touch_last_active
  after insert on public.ui_events
  for each row execute function public.touch_profile_last_active();

-- 지금까지의 기록으로 채우기
update public.profiles p
   set last_active_at = s.latest
  from (
    select q.id,
      greatest(
        (select max(a.occurred_at) from public.activity_events a where a.user_id = q.id and a.occurred_at <= now()),
        (select max(e.occurred_at) from public.ui_events e where e.user_id = q.id and e.occurred_at <= now())
      ) as latest
    from public.profiles q
  ) s
 where s.id = p.id
   and s.latest is not null
   and (p.last_active_at is null or p.last_active_at < s.latest);
