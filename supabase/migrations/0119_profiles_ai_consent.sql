-- 0119_profiles_ai_consent.sql (다시 실행해도 안전) — 12/10 애플 심사 5.1.2(i)
--
-- AI 이력서 · 자기소개서 점검/작성 도움, AI 직업진단은 작성 내용을 Anthropic(미국)의 Claude 로 보낸다.
-- 보내기 전에 알리고 동의를 받아야 해서, 회원의 동의 시각을 다른 동의(marketing_consent_at · privacy_consent_at)와
-- 같은 자리(profiles)에 둔다. 값이 있으면 동의, null 이면 미동의(처음 AI 를 쓸 때 묻는다) · 철회하면 null 로 되돌린다.
--
-- 쓰기는 서버(서비스 키, src/features/ai-consent/ai-consent.server.ts)로만 된다. 로그인 회원이 공개 키 + 자기 토큰으로
-- profiles 를 직접 고치는 길은 0106 의 trg_profiles_zz_guard_privileged 트리거가 막는다(허용 열은 last_active_at · updated_at 뿐 —
-- 새 열 ai_consent_at 도 자동으로 막힌다). 그래서 이 파일에 따로 권한 · 정책을 더하지 않는다.
--
-- 순서: 이 파일을 먼저 적용하고 코드를 배포한다. 코드가 먼저 나가면 동의 저장이 실패해(열 없음) AI 기능을 못 쓴다.

alter table public.profiles
  add column if not exists ai_consent_at timestamptz;

comment on column public.profiles.ai_consent_at is
  '외부 AI(Anthropic Claude, 미국) 전송 동의 시각. null = 미동의 또는 철회.';

-- 롤백: alter table public.profiles drop column if exists ai_consent_at;
