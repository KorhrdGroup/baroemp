/*
  지원금 진단 "가구 특성" 중 장애 여부는 건강에 관한 정보 = 개인정보 보호법 제23조의 민감정보다.
  다른 개인정보 동의와 따로, 고를 때 한 번 더 동의를 받고(SensitiveTraitConsent), 동의 시각을 답에 남긴다(answers.sensitiveConsentAt).
  서버는 동의 없이 들어온 민감 특성을 지우고 저장한다(stripUnconsentedSensitiveTraits — 옛 화면 · 조작된 요청 대비).
  테스트: sensitive-consent.test.ts
*/
import type { SupportAssessmentAnswers } from "@/types";

/** 따로 동의가 필요한 가구 특성 코드 */
export const SENSITIVE_TRAITS: readonly string[] = ["disability"];

export function isSensitiveTrait(code: string): boolean {
  return SENSITIVE_TRAITS.includes(code);
}

/** 동의 시각이 실제 날짜인지(아무 글자나 넣어 동의한 것처럼 저장하지 못하게) */
function isConsentTime(v: unknown): boolean {
  return (
    typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v))
  );
}

/**
 * 저장 · 불러오기 전에 민감 특성을 정리한다.
 * - 동의 시각이 없거나 날짜가 아니면 민감 특성(장애)을 뺀다
 * - 민감 특성이 없으면 남은 동의 시각도 지운다(선택을 풀었을 때)
 * 그 밖의 값은 그대로. 바꿀 것이 없으면 같은 객체를 돌려준다.
 */
export function stripUnconsentedSensitiveTraits<
  T extends Partial<SupportAssessmentAnswers>,
>(answers: T): T {
  const traits = answers.householdTraits;
  const consented = isConsentTime(answers.sensitiveConsentAt);
  const kept =
    traits && !consented && traits.some(isSensitiveTrait)
      ? traits.filter((t) => !isSensitiveTrait(t))
      : traits;
  const hasSensitive = (kept ?? []).some(isSensitiveTrait);
  const dropConsent =
    answers.sensitiveConsentAt !== undefined && (!hasSensitive || !consented);
  if (kept === traits && !dropConsent) return answers;
  const next = { ...answers, householdTraits: kept };
  if (dropConsent) delete next.sensitiveConsentAt;
  if (kept === undefined) delete next.householdTraits;
  return next;
}
