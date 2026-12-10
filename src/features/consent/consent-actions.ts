"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { requireSessionUser } from "@/lib/auth/session";
import { loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import {
  CONSENT_PATH,
  optionalConsentsToSave,
  optionalConsentsToShow,
  parseConsentChoices,
  requiredConsentError,
  TERMS_VERSION,
} from "@/lib/consent/consent-gate";
import { applyMarketingConsent } from "@/features/profile/marketing-consent";
import { grantAiConsent } from "@/features/ai-consent/ai-consent.server";
import { grantLocationConsent } from "@/features/location-consent/location-consent.server";

/*
  필수 동의 화면(/consent)의 [동의하고 시작하기].
  - [필수] 이용약관 · 개인정보 수집·이용: 둘 다 체크해야 저장한다(화면과 같은 검사 — requiredConsentError).
    profiles.terms_agreed_at · terms_version · privacy_agreed_at(0121)에 지금 시각. 기존 privacy_consent_at 은 건드리지 않는다.
  - [선택] 마케팅 · AI 국외 이전 · 위치기반서비스: 화면에 보여 준(아직 동의 안 한) 항목 가운데 체크한 것만, 기존 저장 길 그대로.
    선택 항목 저장이 실패해도 필수 동의는 남기고 넘어간다(각 기능을 쓸 때 · 설정에서 다시 켤 수 있다).
  - 끝나면 레이아웃을 다시 그리게 하고(동의 화면으로 보내는 부품이 빠지게) next 로 보낸다.
  회원에게 보일 실패는 던지지 않고 값으로 돌려준다.
*/

export async function agreeConsentsAction(input: { choices: unknown; next?: string }): Promise<{ ok: false; error: string }> {
  const user = await requireSessionUser();
  const choices = parseConsentChoices(input?.choices);
  const missing = requiredConsentError(choices);
  if (missing) return { ok: false, error: missing };

  const repo = getProfileRepository();
  const ua = (await headers()).get("user-agent");
  const landing = loginLandingPath(ua);
  let next = sanitizeNextPath(typeof input?.next === "string" ? input.next : "", landing);
  if (next === CONSENT_PATH || next.startsWith(`${CONSENT_PATH}?`) || next.startsWith(`${CONSENT_PATH}/`)) next = landing;

  let saved: { marketing: boolean; ai: boolean; location: boolean };
  try {
    const profile = await repo.findById(user.id);
    if (!profile) throw new Error("프로필 없음");
    const toSave = optionalConsentsToSave(
      optionalConsentsToShow({
        marketingConsent: profile.marketingConsent,
        aiConsentAt: profile.aiConsentAt,
        locationConsentAt: profile.locationConsentAt,
      }),
      choices,
    );
    const now = new Date().toISOString();
    const updated = await repo.update(user.id, { termsAgreedAt: now, termsVersion: TERMS_VERSION, privacyAgreedAt: now });
    if (!updated?.termsAgreedAt) throw new Error("이용약관 동의 저장 확인 실패");
    saved = toSave;
  } catch (error) {
    console.error("[consent] 필수 동의 저장 실패", error instanceof Error ? error.message : error);
    return { ok: false, error: "동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }

  const optional = await Promise.allSettled([
    saved.marketing ? applyMarketingConsent(user.id, true) : Promise.resolve(false),
    saved.ai ? grantAiConsent(user.id, { source: "consent" }) : Promise.resolve(null),
    saved.location ? grantLocationConsent(user.id, { source: "consent" }) : Promise.resolve(null),
  ]);
  optional.forEach((r) => {
    if (r.status === "rejected") console.error("[consent] 선택 동의 저장 실패", r.reason instanceof Error ? r.reason.message : r.reason);
  });

  await logActivityEvent({
    userId: user.id,
    eventType: "terms_agreed",
    entityType: "career_profile",
    metadata: { version: TERMS_VERSION, marketing: saved.marketing, ai: saved.ai, location: saved.location },
  }).catch(() => {});

  // 레이아웃(동의 화면으로 보내는 부품 · 위치 동의 값)을 다시 그린다
  revalidatePath("/", "layout");
  redirect(next, RedirectType.replace);
}
