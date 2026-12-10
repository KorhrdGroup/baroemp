import "server-only";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { decideAiConsent, type AiConsentRequired } from "@/lib/ai/ai-consent";
import type { AiConsentSource } from "@/features/auth/signup-consents";

/*
  외부 AI 전송 동의 — 서버 쪽 확인 · 저장 · 철회. 저장 자리는 다른 동의와 같은 profiles(ai_consent_at, 0119).
  AI 직업진단 · 이력서 · 자기소개서 AI 는 모두 로그인 회원만 쓸 수 있어 회원 프로필만 본다(비회원이 외부 AI 로 보내는 길은 없다).
*/

/**
 * 외부 AI 를 실제로 쓰는 환경인지. AI 이력서 Provider(mock-ai-resume.provider.ts)와 같은 기준으로,
 * 키가 있으면 Claude 로 보낸다. 직업진단(isAiAvailable)은 공백을 잘라 보지만, 여기선 넓게 잡아 덜 막는 일이 없게 한다.
 */
export function isExternalAiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** 동의가 없으면 AI_CONSENT_REQUIRED, 있으면(또는 외부 AI 를 안 쓰면) null. 프로필을 못 읽으면 던진다(보내지 않는 쪽). */
export async function checkAiConsent(userId: string): Promise<AiConsentRequired | null> {
  if (!isExternalAiEnabled()) return null;
  const profile = await getProfileRepository().findById(userId);
  return decideAiConsent({ externalAi: true, consentAt: profile?.aiConsentAt });
}

/**
 * 동의를 묻지 않고 "동의가 있을 때만 AI 를 쓰고 없으면 AI 없이 이어 가는" 곳(직업진단 결과 요약)용.
 * 통과면 true. 동의가 없거나 확인 중 오류면 false — 보내지 않는 쪽으로.
 */
export async function aiConsentGranted(userId: string): Promise<boolean> {
  try {
    return (await checkAiConsent(userId)) === null;
  } catch {
    return false;
  }
}

/** 지금 동의 시각(없으면 null). 설정 화면 표시용. */
export async function readAiConsentAt(userId: string): Promise<string | null> {
  const profile = await getProfileRepository().findById(userId);
  return profile?.aiConsentAt ?? null;
}

/**
 * 동의 저장. 이미 동의했으면 처음 시각을 그대로 둔다. 저장된 동의 시각을 돌려준다.
 * source: 어디서 동의했는지(가입 화면 · 소셜 가입 마무리 창). 없으면 AI 기능을 처음 쓸 때의 동의 창 · 설정.
 */
export async function grantAiConsent(userId: string, options: { source?: AiConsentSource } = {}): Promise<string> {
  const repo = getProfileRepository();
  const profile = await repo.findById(userId);
  if (!profile) throw new Error("프로필이 없어 AI 동의를 저장하지 못했습니다.");
  if (profile.aiConsentAt) return profile.aiConsentAt;
  const now = new Date().toISOString();
  const saved = await repo.update(userId, { aiConsentAt: now });
  if (!saved?.aiConsentAt) throw new Error("AI 동의를 저장하지 못했습니다.");
  await logActivityEvent({
    userId,
    eventType: "ai_consent_changed",
    entityType: "career_profile",
    metadata: options.source ? { consent: true, source: options.source } : { consent: true },
  }).catch(() => {});
  return saved.aiConsentAt;
}

/** 철회. 다음 AI 사용 때 다시 묻는다. */
export async function revokeAiConsent(userId: string): Promise<void> {
  const repo = getProfileRepository();
  const profile = await repo.findById(userId);
  if (!profile?.aiConsentAt) return;
  await repo.update(userId, { aiConsentAt: null });
  await logActivityEvent({
    userId,
    eventType: "ai_consent_changed",
    entityType: "career_profile",
    metadata: { consent: false },
  }).catch(() => {});
}
