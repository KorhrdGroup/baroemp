-- 0108_push_funnel.sql
-- 이사님 요청 30번: 푸시(발송 건)마다 "보냄 → 열어 봄 → 열고 나서 행동" 숫자를 관리자 > 앱 푸시 화면에 보여 준다.
--
-- 지금까지는 푸시를 보낸 기록이 어디에도 남지 않았고, 알림 열기 기록(ui_events 의 push_opened)에도
-- "어느 푸시였는지"가 없었다. 그래서
--  1) push_campaigns: 관리자가 보낸 푸시 한 건(제목 · 내용 · 이동 주소 · 대상 · 보낸 기기 수).
--  2) push_campaign_recipients: 그 푸시가 실제로 간 기기 한 대당 한 줄(회원이면 회원 번호, 비로그인 기기면 비움).
--     토큰(기기 주소)은 적지 않는다 — 숫자를 세는 데 필요 없다.
--  3) ui_events.push_campaign_id: 알림을 눌러 열었을 때 그 푸시 번호(앱이 알림 데이터의 cid 를 /api/track 으로 보낸다).
--  4) admin_push_funnel(): 최근 푸시 순으로 보낸 수 · 연 수 · 행동한 수를 한 번에 센다(1,000줄 조회 상한을 피해 DB 에서 집계).
--     이 기능을 넣기 전 열기 기록(푸시 번호 없음)은 "어느 푸시인지 모름" 한 줄로 따로 묶는다.
-- 테스트 계정(profiles.is_test) · 직원(role <> 'USER')은 모든 숫자에서 뺀다(0104 규칙).
-- 표는 서버(service role)만 읽고 쓴다 → RLS 를 켜고 정책은 두지 않는다. 함수도 service_role 만 부를 수 있다.
-- 다시 실행해도 안전하다(if not exists · create or replace · drop function if exists).

create table if not exists public.push_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  url text,
  -- me: 관리자 본인 기기(시험) · member: 회원 한 명 · all: 전체 기기
  target text not null check (target in ('me', 'member', 'all')),
  sent_by uuid references public.profiles (id) on delete set null,
  -- 발송 결과(테스트 · 직원 기기 포함한 그대로의 숫자). 보내는 중이면 비어 있다.
  devices_sent integer,
  devices_failed integer,
  created_at timestamptz not null default now()
);

create index if not exists push_campaigns_created_at_idx on public.push_campaigns (created_at desc);
alter table public.push_campaigns enable row level security;
comment on table public.push_campaigns is '관리자가 보낸 앱 푸시 한 건(관리자 > 앱 푸시). 서버만 접근.';

create table if not exists public.push_campaign_recipients (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.push_campaigns (id) on delete cascade,
  -- 비로그인 기기면 null. 회원이 탈퇴하면 그 줄도 지운다(열기 기록 ui_events 도 함께 지워지므로 숫자가 맞는다).
  user_id uuid references public.profiles (id) on delete cascade
);

create index if not exists push_campaign_recipients_campaign_idx on public.push_campaign_recipients (campaign_id);
alter table public.push_campaign_recipients enable row level security;
comment on table public.push_campaign_recipients is '푸시가 실제로 간 기기 한 대당 한 줄(회원 번호 또는 비로그인=null). 토큰은 적지 않는다. 서버만 접근.';

-- 알림을 눌러 열었을 때 어느 푸시였는지. 앱이 보내는 값이라 외래키는 걸지 않는다(모르는 번호는 집계에서 버린다).
alter table public.ui_events add column if not exists push_campaign_id uuid;
comment on column public.ui_events.push_campaign_id is 'push_opened 일 때 어느 푸시(push_campaigns.id)를 열었는지. 0108 전 기록은 비어 있다.';

create index if not exists ui_events_push_opened_idx
  on public.ui_events (push_campaign_id, occurred_at)
  where event_type = 'push_opened';

/*
  푸시별 보냄 → 열어 봄 → 행동.
  - 받은 사람(recipients) = 회원 수(같은 회원의 기기 여러 대는 1명) + 비로그인 기기 수.
  - 연 사람(opened)       = 그 푸시를 눌러 연 사람. 같은 사람이 여러 번 열어도 1명
                            (회원은 회원 번호, 비로그인은 기기의 비회원 ID 로 묶는다).
  - 행동한 사람(acted)    = 연 사람 중, 처음 연 때부터 p_action_hours 시간 안에 의미 있는 활동을 한 사람.
      기본 24시간: 푸시는 "지금 한번 보세요" 하고 부르는 것이라 효과가 그날 안에 몰린다. 저녁에 열어 두고
      다음 날 아침에 마저 보는 경우까지 담되, 며칠 뒤 스스로 들어온 활동까지 푸시 덕으로 세지 않게 하루로 끊는다.
      열기 기록(/api/track)과 도착 화면의 활동 기록은 거의 동시에 서버에 들어와 순서가 뒤바뀔 수 있어 2분 앞까지 본다.
  - 의미 있는 활동: 공고 상세 · 공고 찜 · 지원하기 · 지원 표시 · 추천 공고 클릭, 지원금 상세 · 지원금 찜 · 지원금 신청 ·
      지원금 찾기 완료, 상담 신청, 직업 진단 시작 · 완료, 이력서 만들기.
      지원금 결과 카드 노출(support_match_viewed)은 화면만 열어도 자동으로 쌓여서 넣지 않는다.
  - 시험 발송(me, 관리자 본인 기기)은 직원 기기라 숫자가 늘 0이 되므로 목록에서 뺀다.
  - 마지막 줄(campaign_id = null)은 어느 푸시인지 모르는 열기(번호 없는 0108 전 기록)를 모은 것. 보낸 수는 알 수 없다.
  - 열기 수는 받은 사람만 센다(회원은 받은 명단에 있을 때, 비회원은 받은 비회원 기기 수까지).
*/
drop function if exists public.admin_push_funnel(int, int);
create or replace function public.admin_push_funnel(p_limit int default 50, p_action_hours int default 24)
returns table (
  campaign_id uuid,
  title text,
  body text,
  url text,
  target text,
  sent_at timestamptz,
  devices_sent integer,
  devices_failed integer,
  recipient_members bigint,
  recipient_guests bigint,
  opened bigint,
  acted bigint
)
language sql stable security definer set search_path = public as $$
  with camp as (
    select c.* from public.push_campaigns c
    where c.target <> 'me'
    order by c.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 500))
  ),
  rcpt as (
    select r.campaign_id,
      count(distinct r.user_id) filter (where r.user_id is not null) as members,
      count(*) filter (where r.user_id is null) as guests
    from public.push_campaign_recipients r
    join camp on camp.id = r.campaign_id
    left join public.profiles p on p.id = r.user_id
    where r.user_id is null or (p.role = 'USER' and not p.is_test)
    group by r.campaign_id
  ),
  -- 열기 기록: 목록에 있는 푸시면 그 번호, 번호 없는 옛 기록(0108 전)은 null 로 묶는다. 한 사람당 처음 연 시각만.
  -- 번호는 앱이 보내 오는 값이라 그대로 믿지 않는다:
  --   · 회원은 그 푸시를 실제로 받은 사람(push_campaign_recipients)일 때만 센다.
  --   · 비회원은 누가 받았는지 기기 단위로만 알 수 있어, 아래 funnel 에서 "받은 비회원 기기 수"를 넘지 않게 자른다.
  --   · 어디에도 없는 번호는 버린다("모름"에도 넣지 않는다 — 아무 번호나 보내 숫자를 늘릴 수 있어서).
  opens as (
    select u.push_campaign_id as campaign_id,
      u.user_id, case when u.user_id is null then u.anonymous_id end as anonymous_id,
      min(u.occurred_at) as opened_at
    from public.ui_events u
    left join public.profiles p on p.id = u.user_id
    where u.event_type = 'push_opened'
      and coalesce(u.user_id::text, u.anonymous_id) is not null
      and (u.user_id is null or (p.role = 'USER' and not p.is_test))
      and (
        u.push_campaign_id is null
        or (
          exists (select 1 from camp where camp.id = u.push_campaign_id)
          and (
            u.user_id is null
            or exists (
              select 1 from public.push_campaign_recipients r
              where r.campaign_id = u.push_campaign_id and r.user_id = u.user_id
            )
          )
        )
      )
    group by 1, 2, 3
  ),
  scored as (
    select o.campaign_id, o.user_id is not null as is_member, coalesce(o.user_id::text, o.anonymous_id) as person,
      (
        (o.user_id is not null and exists (
          select 1 from public.activity_events a
          where a.user_id = o.user_id
            and a.occurred_at >= o.opened_at - interval '2 minutes'
            and a.occurred_at < o.opened_at + make_interval(hours => greatest(1, least(coalesce(p_action_hours, 24), 168)))
            and a.event_type = any (array[
              'job_detail_viewed', 'job_bookmarked', 'job_apply_clicked', 'job_application_reported',
              'job_recommendation_clicked', 'curation_job_clicked',
              'support_viewed', 'support_program_detail_viewed', 'support_bookmarked', 'support_apply_clicked',
              'support_search_completed',
              'consultation_requested',
              'assessment_started', 'assessment_completed', 'assessment_ai_started',
              'resume_created'
            ])
        ))
        or (o.user_id is null and exists (
          select 1 from public.activity_events a
          where a.anonymous_id = o.anonymous_id
            and a.occurred_at >= o.opened_at - interval '2 minutes'
            and a.occurred_at < o.opened_at + make_interval(hours => greatest(1, least(coalesce(p_action_hours, 24), 168)))
            and a.event_type = any (array[
              'job_detail_viewed', 'job_bookmarked', 'job_apply_clicked', 'job_application_reported',
              'job_recommendation_clicked', 'curation_job_clicked',
              'support_viewed', 'support_program_detail_viewed', 'support_bookmarked', 'support_apply_clicked',
              'support_search_completed',
              'consultation_requested',
              'assessment_started', 'assessment_completed', 'assessment_ai_started',
              'resume_created'
            ])
        ))
      ) as did_act
    from opens o
  ),
  funnel as (
    select s.campaign_id,
      count(distinct s.person) filter (where s.is_member) as opened_m,
      count(distinct s.person) filter (where not s.is_member) as opened_g,
      count(distinct s.person) filter (where s.is_member and s.did_act) as acted_m,
      count(distinct s.person) filter (where not s.is_member and s.did_act) as acted_g
    from scored s
    group by s.campaign_id
  )
  select camp.id, camp.title, camp.body, camp.url, camp.target, camp.created_at, camp.devices_sent, camp.devices_failed,
    coalesce(rcpt.members, 0), coalesce(rcpt.guests, 0),
    coalesce(f.opened_m, 0) + least(coalesce(f.opened_g, 0), coalesce(rcpt.guests, 0)),
    coalesce(f.acted_m, 0) + least(coalesce(f.acted_g, 0), coalesce(rcpt.guests, 0))
  from camp
  left join rcpt on rcpt.campaign_id = camp.id
  left join funnel f on f.campaign_id = camp.id
  union all
  select null, null, null, null, null, null, null, null, 0, 0, f.opened_m + f.opened_g, f.acted_m + f.acted_g
  from funnel f where f.campaign_id is null
  order by 6 desc nulls last;
$$;

revoke all on function public.admin_push_funnel(int, int) from public, anon, authenticated;
grant execute on function public.admin_push_funnel(int, int) to service_role;
