-- 0118_close_null_user_rls.sql (보안, 다시 실행해도 안전) — 12/9 전수조사 2차
--
-- 문제: 진단 · 활동 · 관심 직업 · 매칭 표의 RLS 가 "user_id IS NULL 인 행"을 누구나(anon 키) 읽고 · 쓰고 · 지우게 열어 뒀다
-- (0013 · 0019 · 0022). 비회원 행을 브라우저가 anon 키로 직접 다룰 때를 대비한 것이었는데,
--  - 회원 탈퇴 시 FK 가 ON DELETE SET NULL 이라 탈퇴 회원의 진단 · 활동 기록이 user_id NULL 로 남아 공개됐고,
--  - 로그인 회원이 그런 행을 UPDATE 로 user_id = 자기 id 로 바꿔 가져갈 수 있었다(USING 은 NULL 이라 통과, WITH CHECK 는 본인이라 통과).
--
-- 우리 코드는 이 표들을 브라우저 · 사용자 세션 클라이언트로 만지지 않는다. 비회원 진단 · 활동 기록 · 관심 직업 · 매칭은
-- 모두 서버 액션/서비스 → 리포지토리 → createAdminSupabaseClient(service_role, RLS 우회) 경로다.
-- 비회원 본인 확인은 RLS 가 아니라 서버의 isSessionOwner(src/lib/auth/session-ownership.ts, anonymous_id 쿠키 대조)가 한다.
-- 그래서 정책에서 "user_id IS NULL" 을 빼도 화면 흐름은 그대로다.
--
-- 바꾸는 것
--  1) 정책 8개에서 "OR user_id IS NULL"(answers 는 "OR s.user_id IS NULL") 제거. 이름 · 명령 · 대상 역할(public)은 운영과 같게.
--     support_assessment_sessions_own 도 WITH CHECK 에 같은 구멍(anon 이 주인 없는 행을 넣을 수 있음)이 있어 함께 닫는다.
--  2) anon 역할의 표 권한 회수(읽기 포함 전부). 정책을 닫으면 anon 은 어차피 한 줄도 못 보지만, 권한까지 없애 두면
--     나중에 누가 정책을 다시 열어도 anon 은 막힌다. service_role 은 RLS · 권한과 무관하게 그대로 쓴다.
--     authenticated 는 그대로 둔다(본인 행만 보이는 정책이 지켜 준다).
--  3) link_anonymous_career_data(가입 · 로그인 때 비회원 기록을 회원으로 옮기는 함수)에 "user_id IS NULL 인 행만" 조건 추가.
--     지금은 anonymous_id 만 맞으면 이미 다른 회원 것인 행도 옮긴다. 회원이 로그인한 채 진단하면 세션에 user_id 와
--     anonymous_id(브라우저 번호)가 같이 남고, 로그아웃해도 브라우저 번호는 그대로라(공용 PC) 다음 사람이 같은 브라우저로
--     로그인하면 앞사람의 진단 · 결과 · 관심 직업 · 매칭이 뒷사람 계정으로 넘어갔다. 함수 시그니처는 그대로라
--     CREATE OR REPLACE 가 기존 실행 권한(service_role 만)을 유지한다.
--
-- 적용 전 운영 정의(12/9 pg_policies 확인)는 파일 끝 롤백 SQL 에 그대로 적어 두었다.

-- 쓰기가 잦은 activity_events 등에 잠금을 오래 기다리지 않게(실패하면 다시 실행).
set local lock_timeout = '5s';

-- ── 1) 정책 ───────────────────────────────────────────────────────────

-- assessment_sessions (ALL)
drop policy if exists assessment_sessions_own on public.assessment_sessions;
create policy assessment_sessions_own on public.assessment_sessions
  for all
  using ((auth.uid() = user_id) or public.is_staff(auth.uid()))
  with check ((auth.uid() = user_id) or public.is_admin(auth.uid()));

-- assessment_answers (ALL, 세션 주인 기준)
drop policy if exists assessment_answers_via_session on public.assessment_answers;
create policy assessment_answers_via_session on public.assessment_answers
  for all
  using (
    exists (
      select 1 from public.assessment_sessions s
      where s.id = assessment_answers.session_id
        and (s.user_id = auth.uid() or public.is_staff(auth.uid()))
    )
  )
  with check (
    exists (
      select 1 from public.assessment_sessions s
      where s.id = assessment_answers.session_id
        and (s.user_id = auth.uid() or public.is_admin(auth.uid()))
    )
  );

-- assessment_results (SELECT / INSERT)
drop policy if exists assessment_results_own on public.assessment_results;
create policy assessment_results_own on public.assessment_results
  for select
  using ((auth.uid() = user_id) or public.is_staff(auth.uid()));

drop policy if exists assessment_results_insert on public.assessment_results;
create policy assessment_results_insert on public.assessment_results
  for insert
  with check ((auth.uid() = user_id) or public.is_admin(auth.uid()));

-- match_results (SELECT). match_results_write(ALL, is_admin)는 그대로 둔다.
drop policy if exists match_results_own on public.match_results;
create policy match_results_own on public.match_results
  for select
  using ((auth.uid() = user_id) or public.is_staff(auth.uid()));

-- activity_events (SELECT / INSERT)
drop policy if exists activity_select on public.activity_events;
create policy activity_select on public.activity_events
  for select
  using ((auth.uid() = user_id) or public.is_staff(auth.uid()));

drop policy if exists activity_insert on public.activity_events;
create policy activity_insert on public.activity_events
  for insert
  with check ((auth.uid() = user_id) or public.is_admin(auth.uid()));

-- user_job_interests (ALL)
drop policy if exists user_job_interests_own on public.user_job_interests;
create policy user_job_interests_own on public.user_job_interests
  for all
  using ((auth.uid() = user_id) or public.is_staff(auth.uid()))
  with check ((auth.uid() = user_id) or public.is_admin(auth.uid()));

-- support_assessment_sessions (ALL) — USING 은 이미 닫혀 있고 WITH CHECK 만 열려 있었다.
drop policy if exists support_assessment_sessions_own on public.support_assessment_sessions;
create policy support_assessment_sessions_own on public.support_assessment_sessions
  for all
  using ((auth.uid() = user_id) or public.is_staff(auth.uid()))
  with check ((auth.uid() = user_id) or public.is_admin(auth.uid()));

-- ── 2) anon 권한 회수 ─────────────────────────────────────────────────
revoke all on table
  public.assessment_sessions,
  public.assessment_answers,
  public.assessment_results,
  public.match_results,
  public.activity_events,
  public.user_job_interests,
  public.support_assessment_sessions
from anon;

-- ── 3) 비회원 기록 병합 함수: 주인 없는 행만 옮긴다 ─────────────────────
create or replace function public.link_anonymous_career_data(p_anonymous_id text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linked_sessions integer := 0;
  v_linked_results integer := 0;
  v_linked_job_interests integer := 0;
  v_linked_match_results integer := 0;
  v_linked_activity_events integer := 0;
begin
  if p_anonymous_id is null or length(trim(p_anonymous_id)) = 0 then
    return jsonb_build_object(
      'linked_sessions', 0, 'linked_results', 0, 'linked_job_interests', 0,
      'linked_match_results', 0, 'linked_activity_events', 0
    );
  end if;

  -- SECURITY DEFINER 함수이므로 실행 권한을 service_role로 제한하는 것이 1차 방어선이지만,
  -- 혹시 다른 role에 EXECUTE가 부여되더라도 "내 계정이 아닌 곳으로 병합"을 막기 위해
  -- auth.uid()가 있는 요청(anon/authenticated JWT 경유)이면 본인 확인을 강제한다.
  -- service_role 경유 호출은 auth.uid()가 null이므로 이 체크를 통과한다.
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'link_anonymous_career_data: not authorized to link data to another user';
  end if;

  -- 0118: 모든 이동은 "user_id IS NULL"(아직 주인 없는 비회원 행)만. 이미 회원 것인 행은 같은 브라우저 번호가 남아 있어도 건드리지 않는다.

  -- assessment_sessions
  update public.assessment_sessions
    set user_id = p_user_id, anonymous_id = null
    where anonymous_id = p_anonymous_id and user_id is null;
  get diagnostics v_linked_sessions = row_count;

  -- assessment_results
  update public.assessment_results
    set user_id = p_user_id, anonymous_id = null
    where anonymous_id = p_anonymous_id and user_id is null;
  get diagnostics v_linked_results = row_count;

  -- user_job_interests: 동일 occupation_id에 대해 이미 회원 소유 행이 있으면
  -- 비회원 행을 지우고(중복 방지), 없으면 회원 소유로 전환한다.
  delete from public.user_job_interests anon_row
    where anon_row.anonymous_id = p_anonymous_id
      and anon_row.user_id is null
      and exists (
        select 1 from public.user_job_interests user_row
        where user_row.user_id = p_user_id
          and user_row.occupation_id = anon_row.occupation_id
      );

  update public.user_job_interests
    set user_id = p_user_id, anonymous_id = null
    where anonymous_id = p_anonymous_id and user_id is null;
  get diagnostics v_linked_job_interests = row_count;

  -- match_results: 동일 target에 대해 회원 소유 행이 이미 있으면 예전 회원 행을 지우고
  -- 비회원(더 최근에 계산됐을 가능성이 높은) 행을 회원 소유로 전환한다.
  delete from public.match_results user_row
    where user_row.user_id = p_user_id
      and exists (
        select 1 from public.match_results anon_row
        where anon_row.anonymous_id = p_anonymous_id
          and anon_row.user_id is null
          and anon_row.target_type = user_row.target_type
          and anon_row.target_id = user_row.target_id
      );

  update public.match_results
    set user_id = p_user_id, source_id = p_user_id::text, anonymous_id = null
    where anonymous_id = p_anonymous_id and user_id is null;
  get diagnostics v_linked_match_results = row_count;

  -- activity_events: 이미 user_id가 있는 행은 건너뛴다 (다른 사용자로 잘못 덮어쓰지 않도록).
  update public.activity_events
    set user_id = p_user_id, anonymous_id = null
    where anonymous_id = p_anonymous_id and user_id is null;
  get diagnostics v_linked_activity_events = row_count;

  -- 병합 기록 (감사 로그)
  insert into public.anonymous_identity_links (anonymous_id, user_id)
    values (p_anonymous_id, p_user_id)
    on conflict (anonymous_id, user_id) do nothing;

  return jsonb_build_object(
    'linked_sessions', v_linked_sessions,
    'linked_results', v_linked_results,
    'linked_job_interests', v_linked_job_interests,
    'linked_match_results', v_linked_match_results,
    'linked_activity_events', v_linked_activity_events
  );
end;
$function$;

-- CREATE OR REPLACE 는 권한을 유지하지만, 0090 과 같은 상태임을 한 번 더 못 박는다.
revoke all on function public.link_anonymous_career_data(text, uuid) from public, anon, authenticated;
grant execute on function public.link_anonymous_career_data(text, uuid) to service_role;

-- ── 롤백 SQL (적용 전 운영 상태로 되돌리기, 12/9 pg_policies · grant 기준) ──────────
-- drop policy if exists assessment_sessions_own on public.assessment_sessions;
-- create policy assessment_sessions_own on public.assessment_sessions for all
--   using ((auth.uid() = user_id) or (user_id is null) or is_staff(auth.uid()))
--   with check ((auth.uid() = user_id) or (user_id is null) or is_admin(auth.uid()));
-- drop policy if exists assessment_answers_via_session on public.assessment_answers;
-- create policy assessment_answers_via_session on public.assessment_answers for all
--   using (exists (select 1 from public.assessment_sessions s where s.id = assessment_answers.session_id
--     and ((s.user_id = auth.uid()) or (s.user_id is null) or is_staff(auth.uid()))))
--   with check (exists (select 1 from public.assessment_sessions s where s.id = assessment_answers.session_id
--     and ((s.user_id = auth.uid()) or (s.user_id is null) or is_admin(auth.uid()))));
-- drop policy if exists assessment_results_own on public.assessment_results;
-- create policy assessment_results_own on public.assessment_results for select
--   using ((auth.uid() = user_id) or (user_id is null) or is_staff(auth.uid()));
-- drop policy if exists assessment_results_insert on public.assessment_results;
-- create policy assessment_results_insert on public.assessment_results for insert
--   with check ((auth.uid() = user_id) or (user_id is null) or is_admin(auth.uid()));
-- drop policy if exists match_results_own on public.match_results;
-- create policy match_results_own on public.match_results for select
--   using ((auth.uid() = user_id) or (user_id is null) or is_staff(auth.uid()));
-- drop policy if exists activity_select on public.activity_events;
-- create policy activity_select on public.activity_events for select
--   using ((auth.uid() = user_id) or (user_id is null) or is_staff(auth.uid()));
-- drop policy if exists activity_insert on public.activity_events;
-- create policy activity_insert on public.activity_events for insert
--   with check ((user_id is null) or (auth.uid() = user_id) or is_admin(auth.uid()));
-- drop policy if exists user_job_interests_own on public.user_job_interests;
-- create policy user_job_interests_own on public.user_job_interests for all
--   using ((auth.uid() = user_id) or (user_id is null) or is_staff(auth.uid()))
--   with check ((auth.uid() = user_id) or (user_id is null) or is_admin(auth.uid()));
-- drop policy if exists support_assessment_sessions_own on public.support_assessment_sessions;
-- create policy support_assessment_sessions_own on public.support_assessment_sessions for all
--   using ((auth.uid() = user_id) or is_staff(auth.uid()))
--   with check ((auth.uid() = user_id) or (user_id is null) or is_admin(auth.uid()));
-- grant select, insert, update, delete, truncate, references, trigger on table
--   public.assessment_sessions, public.assessment_answers, public.assessment_results, public.match_results,
--   public.activity_events, public.user_job_interests, public.support_assessment_sessions
-- to anon;
-- 함수(12/9 운영 pg_get_functiondef 기준, 주석만 줄임):
-- create or replace function public.link_anonymous_career_data(p_anonymous_id text, p_user_id uuid)
-- returns jsonb language plpgsql security definer set search_path to 'public' as $function$
-- declare
--   v_linked_sessions integer := 0; v_linked_results integer := 0; v_linked_job_interests integer := 0;
--   v_linked_match_results integer := 0; v_linked_activity_events integer := 0;
-- begin
--   if p_anonymous_id is null or length(trim(p_anonymous_id)) = 0 then
--     return jsonb_build_object('linked_sessions', 0, 'linked_results', 0, 'linked_job_interests', 0,
--       'linked_match_results', 0, 'linked_activity_events', 0);
--   end if;
--   if auth.uid() is not null and auth.uid() <> p_user_id then
--     raise exception 'link_anonymous_career_data: not authorized to link data to another user';
--   end if;
--   update public.assessment_sessions set user_id = p_user_id, anonymous_id = null where anonymous_id = p_anonymous_id;
--   get diagnostics v_linked_sessions = row_count;
--   update public.assessment_results set user_id = p_user_id, anonymous_id = null where anonymous_id = p_anonymous_id;
--   get diagnostics v_linked_results = row_count;
--   delete from public.user_job_interests anon_row where anon_row.anonymous_id = p_anonymous_id
--     and exists (select 1 from public.user_job_interests user_row where user_row.user_id = p_user_id and user_row.occupation_id = anon_row.occupation_id);
--   update public.user_job_interests set user_id = p_user_id, anonymous_id = null where anonymous_id = p_anonymous_id;
--   get diagnostics v_linked_job_interests = row_count;
--   delete from public.match_results user_row where user_row.user_id = p_user_id
--     and exists (select 1 from public.match_results anon_row where anon_row.anonymous_id = p_anonymous_id
--       and anon_row.target_type = user_row.target_type and anon_row.target_id = user_row.target_id);
--   update public.match_results set user_id = p_user_id, source_id = p_user_id::text, anonymous_id = null where anonymous_id = p_anonymous_id;
--   get diagnostics v_linked_match_results = row_count;
--   update public.activity_events set user_id = p_user_id, anonymous_id = null where anonymous_id = p_anonymous_id and user_id is null;
--   get diagnostics v_linked_activity_events = row_count;
--   insert into public.anonymous_identity_links (anonymous_id, user_id) values (p_anonymous_id, p_user_id) on conflict (anonymous_id, user_id) do nothing;
--   return jsonb_build_object('linked_sessions', v_linked_sessions, 'linked_results', v_linked_results,
--     'linked_job_interests', v_linked_job_interests, 'linked_match_results', v_linked_match_results,
--     'linked_activity_events', v_linked_activity_events);
-- end;
-- $function$;
-- revoke all on function public.link_anonymous_career_data(text, uuid) from public, anon, authenticated;
-- grant execute on function public.link_anonymous_career_data(text, uuid) to service_role;
--   (네 군데 update 와 두 군데 delete 에서 "user_id is null" 조건만 빠진 것). 실행 권한은 0090 과 같이 service_role 만.
