/*
  가입 때 받는 동의 값 처리(화면 · 서버가 같이 쓰는 순수 함수).

  - 이메일 가입(signup-view · signUpAction): [필수] 이용약관, [필수] 개인정보 수집·이용, [선택] 마케팅·알림톡, [선택] AI 국외 이전.
  - 소셜 가입 · 동의 기록이 없는 기존 회원: 필수 동의 화면(/consent, lib/consent/consent-gate.ts)이 따로 묻는다.

  AI 국외 이전 동의(Anthropic, 미국)는 개인정보 보호법상 다른 동의와 구분해 따로 받는 선택 항목이다.
  거부해도 가입 · AI 없는 기능은 그대로 쓸 수 있어야 하므로 가입 검증(validateSignup)에는 넣지 않는다.
*/

/** 폼 값이 체크로 넘어왔는지. 가입 화면은 hidden input 에 "on", 다른 경로는 "true" 를 쓴다. */
export function isConsentChecked(value: FormDataEntryValue | null | undefined): boolean {
  return value === "on" || value === "true";
}

export interface SignupConsents {
  terms: boolean;
  privacy: boolean;
  marketing: boolean;
  ai: boolean;
}

/** 가입 폼(hidden input termsConsent · privacyConsent · marketingConsent · aiConsent)에서 동의 값을 읽는다. */
export function readSignupConsents(get: (name: string) => FormDataEntryValue | null): SignupConsents {
  return {
    terms: isConsentChecked(get("termsConsent")),
    privacy: isConsentChecked(get("privacyConsent")),
    marketing: isConsentChecked(get("marketingConsent")),
    ai: isConsentChecked(get("aiConsent")),
  };
}

/** "약관 전체 동의"가 켜져 보이는지 — 필수 · 선택 모두 체크일 때만. */
export function allSignupConsentsChecked(c: SignupConsents): boolean {
  return c.terms && c.privacy && c.marketing && c.ai;
}

/** "약관 전체 동의"를 누를 때 — 모든 항목을 같은 값으로. */
export function setAllSignupConsents(checked: boolean): SignupConsents {
  return { terms: checked, privacy: checked, marketing: checked, ai: checked };
}

/* ── AI 동의 기록의 출처(활동 로그 metadata.source) ── */

/** signup = 이메일 가입 화면, social_signup = 예전 소셜 가입 마무리 창(기록 호환), consent = 필수 동의 화면(/consent) */
export const AI_CONSENT_SOURCES = ["signup", "social_signup", "consent"] as const;
export type AiConsentSource = (typeof AI_CONSENT_SOURCES)[number];

/** 서버 액션이 받은 출처 값을 허용 목록으로만 거른다(그 밖의 값은 undefined — 기록에 출처를 남기지 않음). */
export function parseAiConsentSource(value: unknown): AiConsentSource | undefined {
  return (AI_CONSENT_SOURCES as readonly unknown[]).includes(value) ? (value as AiConsentSource) : undefined;
}
