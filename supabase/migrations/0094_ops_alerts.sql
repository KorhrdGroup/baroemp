-- 0094_ops_alerts.sql (다시 실행해도 안전)
-- 운영자 알림(문자)을 같은 일로 여러 번 보내지 않게 마지막 발송 시각을 남긴다.
-- 예: 인증 문자 하루 한도에 걸리면 공격이 이어지는 동안 요청마다 한도에 걸리는데, 운영자 문자는 6시간에 한 번만 간다.
-- 서버(service_role)만 읽고 쓴다.

create table if not exists public.ops_alerts (
  key text primary key check (char_length(key) between 1 and 100),
  last_sent_at timestamptz not null default now()
);

alter table public.ops_alerts enable row level security;
revoke all on table public.ops_alerts from public, anon, authenticated;
grant all on table public.ops_alerts to service_role;

/*
  알림을 보내도 되는지 확인하면서 발송 시각을 남긴다(한 번에, 동시에 와도 한 곳만 true).
  처음이거나 마지막 발송이 p_cooldown 보다 오래됐으면 true, 아니면 false.
*/
create or replace function public.claim_ops_alert(p_key text, p_cooldown interval)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_key text;
begin
  insert into public.ops_alerts as a (key, last_sent_at)
  values (p_key, now())
  on conflict (key) do update set last_sent_at = now()
    where a.last_sent_at < now() - p_cooldown
  returning a.key into v_key;
  return v_key is not null;
end;
$$;

revoke all on function public.claim_ops_alert(text, interval) from public, anon, authenticated;
grant execute on function public.claim_ops_alert(text, interval) to service_role;
