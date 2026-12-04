-- 0091_consultation_requests.sql (다시 실행해도 안전)
-- 1:1 취업컨설팅 신청을 전용 표로 옮긴다.
-- 예전에는 활동 기록(activity_events.metadata)에 이름 · 연락처 · 내용을 그대로 넣어 두었다.
--  - 처리 상태(연락함 · 일정 잡음 · 완료)를 남길 곳이 없었다.
--  - 신청 횟수 제한이 없어 같은 번호 · 같은 곳에서 끝없이 보낼 수 있었다.
-- 이 표는 서버(service_role)만 읽고 쓴다. 회원 · 비회원 화면에서 직접 열 수 없다.

create table if not exists public.consultation_requests (
  id uuid primary key default gen_random_uuid(),
  -- 회원이 탈퇴하면 신청서도 함께 지운다(이름 · 연락처가 들어 있는 개인정보).
  -- 비회원으로 신청한 뒤 가입하면 가입 때 회원 것으로 옮긴다(identity-link.service.ts).
  user_id uuid references public.profiles (id) on delete cascade,
  anonymous_id text,
  name text not null check (char_length(name) between 1 and 50),
  phone text not null check (phone ~ '^0[0-9]{8,10}$'),
  channel text not null check (channel in ('phone', 'video', 'in_person', 'chat')),
  topic text not null check (char_length(topic) between 1 and 2000),
  status text not null default 'new'
    check (status in ('new', 'contacted', 'scheduled', 'done', 'cancelled', 'spam')),
  -- 같은 곳에서 몰아 보내는 것을 막는 데만 쓴다. IP 원문은 저장하지 않는다(HMAC).
  ip_hash text,
  -- 예전 활동 기록에서 옮겨 온 행(중복 이관 방지).
  source_event_id uuid unique,
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists consultation_requests_created_idx on public.consultation_requests (created_at desc);
create index if not exists consultation_requests_phone_idx on public.consultation_requests (phone, created_at desc);
create index if not exists consultation_requests_ip_idx on public.consultation_requests (ip_hash, created_at desc) where ip_hash is not null;
create index if not exists consultation_requests_user_idx on public.consultation_requests (user_id, created_at desc) where user_id is not null;

drop trigger if exists trg_consultation_requests_updated_at on public.consultation_requests;
create trigger trg_consultation_requests_updated_at
  before update on public.consultation_requests
  for each row execute function public.set_updated_at();

alter table public.consultation_requests enable row level security;
revoke all on table public.consultation_requests from public, anon, authenticated;
grant all on table public.consultation_requests to service_role;

/*
  신청 접수(한 번에 확인 + 저장). 여러 요청이 동시에 와도 횟수 세기가 어긋나지 않게 잠근 채로 처리한다.
  돌려주는 값:
   - 'created'   : 새로 접수함 (out_id 에 신청 번호)
   - 'duplicate' : 같은 번호로 24시간 안에 아직 처리 전인 신청이 있음 → 새로 만들지 않고 그 신청 뒤에 덧붙임(회원에게는 접수됨으로 안내)
   - 'limited'   : 너무 자주 보냄
  제한: 같은 번호 하루 3건, 같은 회원 하루 3건, 같은 곳(IP) 1시간 5건 · 하루 20건.
*/
create or replace function public.submit_consultation_request(
  p_user uuid,
  p_anonymous_id text,
  p_name text,
  p_phone text,
  p_channel text,
  p_topic text,
  p_ip_hash text,
  out result text,
  out out_id uuid
)
language plpgsql security definer set search_path = public
as $$
declare
  v_cnt integer;
  v_topic text;
  v_name text;
  v_channel text;
  v_extra text;
begin
  perform pg_advisory_xact_lock(hashtext('consultation_requests'));

  select id into out_id from public.consultation_requests
    where phone = p_phone and status = 'new' and created_at > now() - interval '24 hours'
    order by created_at desc limit 1;
  if out_id is not null then
    -- 아직 처리 전이면 새로 만들지 않고 그 신청 뒤에 덧붙인다. 처음 이름 · 채널은 바꾸지 않는다
    -- (같은 번호로 다른 사람이 보낼 수도 있어서, 덮어쓰면 처음 신청이 흔적 없이 사라진다).
    select topic, name, channel into v_topic, v_name, v_channel from public.consultation_requests where id = out_id;
    if v_name = p_name and v_channel = p_channel and position(btrim(p_topic) in v_topic) > 0 then
      result := 'duplicate';  -- 같은 내용을 또 보냄: 바꿀 것 없음
      return;
    end if;
    -- 덧붙일 문단을 먼저 만들고, 이미 붙어 있으면(채널만 바꿔 같은 글을 또 누른 경우) 다시 붙이지 않는다.
    v_extra := '[다시 보낸 내용'
      || case when v_name <> p_name then ' · 이름 ' || p_name else '' end
      || case when v_channel <> p_channel then ' · ' || case p_channel when 'phone' then '전화' when 'video' then '화상' when 'in_person' then '방문' else '채팅' end || ' 상담' else '' end
      || '] ' || btrim(p_topic);
    if position(v_extra in v_topic) > 0 then
      result := 'duplicate';
      return;
    end if;
    v_topic := v_topic || E'\n\n' || v_extra;
    if char_length(v_topic) > 2000 then
      result := 'limited';  -- 더 덧붙일 자리가 없음: 접수됐다고 안내하면서 내용을 버리지 않게
      return;
    end if;
    update public.consultation_requests set topic = v_topic where id = out_id;
    result := 'duplicate';
    return;
  end if;

  select count(*) into v_cnt from public.consultation_requests
    where phone = p_phone and created_at > now() - interval '24 hours';
  if v_cnt >= 3 then result := 'limited'; return; end if;

  if p_user is not null then
    select count(*) into v_cnt from public.consultation_requests
      where user_id = p_user and created_at > now() - interval '24 hours';
    if v_cnt >= 3 then result := 'limited'; return; end if;
  end if;

  if p_ip_hash is not null then
    select count(*) into v_cnt from public.consultation_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
    if v_cnt >= 5 then result := 'limited'; return; end if;
    select count(*) into v_cnt from public.consultation_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '24 hours';
    if v_cnt >= 20 then result := 'limited'; return; end if;
  end if;

  insert into public.consultation_requests (user_id, anonymous_id, name, phone, channel, topic, ip_hash)
  values (p_user, p_anonymous_id, p_name, p_phone, p_channel, p_topic, p_ip_hash)
  returning id into out_id;
  result := 'created';
end;
$$;

revoke all on function public.submit_consultation_request(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_consultation_request(uuid, text, text, text, text, text, text) to service_role;

-- 예전 활동 기록에 쌓인 신청을 옮긴다. 형식이 맞지 않는 값은 건너뛴다.
insert into public.consultation_requests (user_id, anonymous_id, name, phone, channel, topic, status, source_event_id, created_at)
select
  e.user_id,
  e.anonymous_id,
  left(btrim(e.metadata->>'name'), 50),
  regexp_replace(e.metadata->>'phone', '[^0-9]', '', 'g'),
  coalesce(nullif(e.metadata->>'channel', ''), 'phone'),
  left(coalesce(nullif(btrim(e.metadata->>'topic'), ''), '(내용 없음)'), 2000),
  'new',
  e.id,
  e.occurred_at
from public.activity_events e
where e.event_type = 'consultation_requested'
  and nullif(btrim(e.metadata->>'name'), '') is not null
  and regexp_replace(coalesce(e.metadata->>'phone', ''), '[^0-9]', '', 'g') ~ '^0[0-9]{8,10}$'
  and coalesce(nullif(e.metadata->>'channel', ''), 'phone') in ('phone', 'video', 'in_person', 'chat')
  -- 회원이 남긴 기록은 회원이 아직 있을 때만, 비회원 기록은 비회원 ID 가 있을 때만 옮긴다.
  -- 회원 칸 · 비회원 칸이 둘 다 비었으면 탈퇴한 회원의 기록이라 옮기지 않는다(옮기면 영영 지워지지 않는다).
  and (
    (e.user_id is not null and exists (select 1 from public.profiles p where p.id = e.user_id))
    or (e.user_id is null and nullif(e.anonymous_id, '') is not null)
  )
on conflict (source_event_id) do nothing;

-- 옮긴 뒤에는 활동 기록에서 이름 · 연락처 · 내용을 지운다(개인정보는 신청 표 한 곳에만 둔다).
-- 형식이 맞지 않거나 탈퇴 회원이라 옮기지 않은 기록도 개인정보는 지운다.
update public.activity_events
set metadata = (metadata - 'name' - 'phone' - 'topic')
where event_type = 'consultation_requested'
  and (metadata ? 'name' or metadata ? 'phone' or metadata ? 'topic');
