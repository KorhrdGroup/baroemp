/*
  필수 동의(이용약관 · 개인정보 수집·이용) 화면(/consent)으로 보낼지 정하는 순수 함수. 서버(레이아웃) · 화면(ConsentGate) · 테스트가 같이 쓴다.
  테스트: consent-gate.test.ts (node --import tsx --test)

  - 대상: 로그인 회원 중 profiles.terms_agreed_at 이 비어 있는 사람(소셜 가입 직후 · 기존 회원 포함).
  - 칸을 못 읽었으면(0121 적용 전 — 42703, 또는 Mock 세션) undefined 로 두고 보내지 않는다. 동의 저장이 실패해 같은 화면에 갇히지 않게.
  - 예외 경로: 동의 화면 자체 · 약관/방침 문서 · 로그인/로그아웃/인증 처리 · API · 관리자 · 정적 파일 · 탈퇴(내 정보).
*/

/** 지금 이용약관 판 = 약관 부칙의 가장 늦은 시행일(제8조 게시물 조항 2026-12-17). 화면 글(/terms)을 바꾸면 이 값도 바꾼다(동의 기록 terms_version 에 남는다). */
export const TERMS_VERSION = "2026-12-17";

/** 동의 화면 주소 */
export const CONSENT_PATH = "/consent";

/**
 * 동의 화면으로 보내지 않는 경로.
 * - /mypage/account: 회원 탈퇴가 이 화면에 있다(웹 탈퇴 단추 · 앱 설정 "회원 탈퇴"가 ?withdraw=1 로 연다). 동의하지 않는 회원도 탈퇴할 수 있어야 한다.
 * - /signup · /find-id · /find-password: 로그인 회원은 proxy 가 이미 돌려보내지만, 돌고 돌지 않게 함께 둔다.
 */
const EXEMPT_EXACT = [
  "/consent",
  "/terms",
  "/privacy",
  "/location-terms",
  "/marketing-consent",
  "/login",
  "/logout",
  "/signup",
  "/find-id",
  "/find-password",
  "/mypage/account",
  // 고객센터: 동의 전에도 문의·도움말은 볼 수 있어야 한다(리뷰 12-10)
  "/support",
] as const;

const EXEMPT_PREFIX = ["/auth/", "/api/", "/admin/", "/_next/", "/print/"] as const;

/** 정적 파일(확장자가 붙은 마지막 조각: /favicon.ico · /icon.svg · /robots.txt 등) */
const STATIC_FILE = /\/[^/]+\.[a-z0-9]{2,5}$/i;

/** 경로(쿼리 · # 없는 pathname)가 동의 화면으로 보내지 않는 곳인지 */
export function isConsentExemptPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if ((EXEMPT_EXACT as readonly string[]).includes(path)) return true;
  if (path === "/auth" || path === "/api" || path === "/admin") return true;
  if (EXEMPT_PREFIX.some((p) => path.startsWith(p))) return true;
  return STATIC_FILE.test(path);
}

/**
 * 이용약관 동의가 필요한지. 문자열 = 동의함, null = 아직 안 함, undefined = 칸을 못 읽음(보내지 않는다).
 */
export function needsTermsConsent(termsAgreedAt: string | null | undefined): boolean {
  return termsAgreedAt === null;
}

export interface ConsentRedirectInput {
  /** 로그인 회원의 terms_agreed_at(비로그인이면 user 자체가 없음 → signedIn false) */
  signedIn: boolean;
  termsAgreedAt: string | null | undefined;
  /** 지금 경로(pathname) */
  pathname: string;
  /** 서버 액션 요청(next-action 머리글) — 액션 응답을 다른 화면으로 바꾸지 않는다(로그아웃 · 탈퇴 · 동의 저장이 막히지 않게) */
  serverAction?: boolean;
  /**
   * 브라우저가 화면을 통째로 여는 요청인지(Sec-Fetch-Dest: document — isDocumentRequest).
   * 아니면(서버 액션 redirect 뒤 Next 가 안에서 다시 그려 오는 요청 · 새로 고침 조각 요청) 서버에서 보내지 않는다.
   * 그때 /consent 로 보내면 브라우저가 /consent 조각을 1초에 열 번씩 끝없이 되풀이하며 하얀 화면이 된다
   * (12-11 이메일 로그인 직후 재현). 대신 그려진 화면의 ConsentGate 가 전체 새로 불러오기로 /consent 에 보낸다.
   * 값을 안 넘기면(undefined) 보낸다.
   */
  documentRequest?: boolean;
}

/**
 * 화면을 통째로 여는 요청인지. Sec-Fetch-Dest 가 있으면 그 값("document")으로, 없으면(iOS 16.3 이하 WebKit 등) Accept 로 본다:
 * 통째로 열 때는 브라우저가 text/html 을 보내고, 서버 액션(text/x-component — 안에서 다시 받아 오는 요청에도 그대로 넘어감) ·
 * 화면 안 이동(*\/*)에는 없다(12-11 Opus 재리뷰).
 * 화면 코드의 headers() 에서는 rsc · next-router-state-tree 머리글이 지워져 보여 이 값들을 쓴다(proxy 에서도 같다, 12-11 확인).
 */
export function isDocumentRequest(secFetchDest: string | null | undefined, accept?: string | null): boolean {
  if (secFetchDest) return secFetchDest === "document";
  return (accept ?? "").includes("text/html");
}

/** 동의 화면으로 보내야 하는지 */
export function shouldRedirectToConsent(input: ConsentRedirectInput): boolean {
  if (!input.signedIn || input.serverAction || input.documentRequest === false) return false;
  if (!needsTermsConsent(input.termsAgreedAt)) return false;
  return !isConsentExemptPath(input.pathname);
}

/** 동의 화면 주소(다 끝나면 돌아갈 곳 next). pathAndSearch 는 "/jobs?keyword=요양" 꼴 */
export function consentRedirectPath(pathAndSearch: string): string {
  const back = pathAndSearch && pathAndSearch.startsWith("/") && !pathAndSearch.startsWith("//") ? pathAndSearch : "/";
  return back === "/" ? `${CONSENT_PATH}?next=%2F` : `${CONSENT_PATH}?next=${encodeURIComponent(back)}`;
}

/* ── 동의 화면의 체크 ── */

/** 동의 화면의 항목. 필수 둘(terms · privacy)과 선택 셋(marketing · ai · location) */
export interface ConsentChoices {
  terms: boolean;
  privacy: boolean;
  marketing: boolean;
  ai: boolean;
  location: boolean;
}

/** 이 회원에게 보여 주는 선택 항목(이미 동의한 선택 항목은 빼고 묻는다) */
export interface OptionalShown {
  marketing: boolean;
  ai: boolean;
  location: boolean;
}

export const NO_CHOICES: ConsentChoices = { terms: false, privacy: false, marketing: false, ai: false, location: false };

/** 이미 동의한 값 → 보여 줄 선택 항목 */
export function optionalConsentsToShow(input: {
  marketingConsent: boolean | undefined;
  aiConsentAt: string | null | undefined;
  locationConsentAt: string | null | undefined;
}): OptionalShown {
  return { marketing: !input.marketingConsent, ai: !input.aiConsentAt, location: !input.locationConsentAt };
}

/** 필수 둘을 다 체크했는지("동의하고 시작하기"를 누를 수 있는지) */
export function requiredConsentsChecked(c: Pick<ConsentChoices, "terms" | "privacy">): boolean {
  return c.terms === true && c.privacy === true;
}

/** 필수 확인(서버 · 화면 같은 말). 빠진 게 없으면 null */
export function requiredConsentError(c: Pick<ConsentChoices, "terms" | "privacy">): string | null {
  if (!c.terms && !c.privacy) return "이용약관과 개인정보 수집·이용에 동의해야 시작할 수 있어요.";
  if (!c.terms) return "이용약관에 동의해야 시작할 수 있어요.";
  if (!c.privacy) return "개인정보 수집·이용에 동의해야 시작할 수 있어요.";
  return null;
}

/** "전체 동의"가 켜져 보이는지 — 보이는 항목이 모두 체크일 때 */
export function allConsentsChecked(shown: OptionalShown, c: ConsentChoices): boolean {
  return c.terms && c.privacy && (!shown.marketing || c.marketing) && (!shown.ai || c.ai) && (!shown.location || c.location);
}

/** "전체 동의"를 누를 때 — 보이는 항목만 같은 값(안 보이는 선택 항목은 거짓으로 둔다 — 이미 동의한 것이라 다시 저장하지 않는다) */
export function setAllConsents(shown: OptionalShown, value: boolean): ConsentChoices {
  return {
    terms: value,
    privacy: value,
    marketing: shown.marketing && value,
    ai: shown.ai && value,
    location: shown.location && value,
  };
}

/** 서버가 저장할 선택 항목 — 보여 준 항목 가운데 체크한 것만 */
export function optionalConsentsToSave(shown: OptionalShown, c: ConsentChoices): OptionalShown {
  return { marketing: shown.marketing && c.marketing, ai: shown.ai && c.ai, location: shown.location && c.location };
}

/** 서버 액션이 받은 값을 엄격히 읽는다(true 만 체크) */
export function parseConsentChoices(input: unknown): ConsentChoices {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    terms: o.terms === true,
    privacy: o.privacy === true,
    marketing: o.marketing === true,
    ai: o.ai === true,
    location: o.location === true,
  };
}
