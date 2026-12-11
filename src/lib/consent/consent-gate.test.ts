import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allConsentsChecked,
  consentRedirectPath,
  isConsentExemptPath,
  isDocumentRequest,
  NO_CHOICES,
  needsTermsConsent,
  optionalConsentsToSave,
  optionalConsentsToShow,
  parseConsentChoices,
  requiredConsentError,
  requiredConsentsChecked,
  setAllConsents,
  shouldRedirectToConsent,
} from "./consent-gate";
import { sanitizeNextPath } from "../auth/redirect";

test("동의 판단: null 만 동의 필요 — 동의 시각이 있거나 칸을 못 읽으면(undefined) 보내지 않는다", () => {
  assert.equal(needsTermsConsent(null), true);
  assert.equal(needsTermsConsent("2026-12-10T00:00:00.000Z"), false);
  assert.equal(needsTermsConsent(undefined), false);
});

test("예외 경로: 동의 화면 · 문서 · 인증 · API · 관리자 · 정적 파일 · 탈퇴(내 정보)", () => {
  for (const p of [
    "/consent",
    "/consent/",
    "/terms",
    "/privacy",
    "/location-terms",
    "/marketing-consent",
    "/login",
    "/logout",
    "/signup",
    "/find-id",
    "/find-password",
    "/auth/callback/kakao",
    "/auth/login/naver",
    "/auth",
    "/api/jobs/map",
    "/api/auth/kakao/native",
    "/admin",
    "/admin/users",
    "/mypage/account",
    "/support",
    "/favicon.ico",
    "/icon.svg",
    "/robots.txt",
    "/sitemap.xml",
    "/_next/static/chunks/a.js",
    "/print/abc",
  ]) {
    assert.equal(isConsentExemptPath(p), true, p);
  }
});

test("예외가 아닌 경로: 홈 · 공고 · 지원금 · 마이 하위 · 온보딩 · 비슷한 이름", () => {
  for (const p of [
    "/",
    "/jobs",
    "/jobs/123",
    "/jobs/map",
    "/benefits",
    "/mypage",
    "/mypage/settings",
    "/mypage/account/extra",
    "/onboarding/profile",
    "/resume",
    "/termsx",
    "/consentx",
    "/administrator",
    "/apix",
    "/benefits",
  ]) {
    assert.equal(isConsentExemptPath(p), false, p);
  }
});

test("shouldRedirectToConsent: 로그인 · 동의 없음 · 예외 아님 · 서버 액션 아님일 때만", () => {
  const base = { signedIn: true, termsAgreedAt: null, pathname: "/jobs" } as const;
  assert.equal(shouldRedirectToConsent(base), true);
  assert.equal(shouldRedirectToConsent({ ...base, signedIn: false }), false);
  assert.equal(shouldRedirectToConsent({ ...base, termsAgreedAt: "2026-12-10T00:00:00Z" }), false);
  assert.equal(shouldRedirectToConsent({ ...base, termsAgreedAt: undefined }), false);
  assert.equal(shouldRedirectToConsent({ ...base, pathname: "/consent" }), false);
  assert.equal(shouldRedirectToConsent({ ...base, pathname: "/mypage/account" }), false);
  assert.equal(shouldRedirectToConsent({ ...base, serverAction: true }), false);
  // 서버 액션 redirect 뒤 안에서 다시 그려 오는 요청(Sec-Fetch-Dest: empty) — 여기서 보내면 하얀 화면 무한 반복(12-11)
  assert.equal(shouldRedirectToConsent({ ...base, documentRequest: false }), false);
  assert.equal(shouldRedirectToConsent({ ...base, documentRequest: true }), true);
});

test("isDocumentRequest: Sec-Fetch-Dest 가 있으면 document 만, 없으면 Accept 에 text/html 이 있을 때만", () => {
  assert.equal(isDocumentRequest("document"), true);
  assert.equal(isDocumentRequest("empty", "text/html"), false);
  assert.equal(isDocumentRequest("iframe"), false);
  // 머리글이 없는 옛 WebKit(iOS 16.3 이하)
  assert.equal(isDocumentRequest(null, "text/html,application/xhtml+xml,*/*;q=0.8"), true);
  assert.equal(isDocumentRequest(null, "text/x-component"), false); // 서버 액션 · 액션 redirect 뒤 안쪽 요청
  assert.equal(isDocumentRequest(undefined, "*/*"), false); // 화면 안 이동
  assert.equal(isDocumentRequest("", null), false);
});

test("consentRedirectPath: 돌아올 곳을 인코딩해 넘기고, 동의 화면이 다시 풀어 쓸 수 있다", () => {
  assert.equal(consentRedirectPath("/"), "/consent?next=%2F");
  assert.equal(consentRedirectPath(""), "/consent?next=%2F");
  assert.equal(consentRedirectPath("//evil.com"), "/consent?next=%2F");
  const p = consentRedirectPath("/jobs?keyword=요양&region=서울");
  assert.ok(p.startsWith("/consent?next="));
  const back = new URL(p, "https://x.invalid").searchParams.get("next");
  assert.equal(back, "/jobs?keyword=요양&region=서울");
  assert.equal(sanitizeNextPath(back), back);
});

test("필수 확인: 이용약관 · 개인정보 둘 다", () => {
  assert.equal(requiredConsentsChecked({ terms: true, privacy: true }), true);
  assert.equal(requiredConsentsChecked({ terms: true, privacy: false }), false);
  assert.equal(requiredConsentsChecked({ terms: false, privacy: true }), false);
  assert.equal(requiredConsentError({ terms: true, privacy: true }), null);
  assert.match(requiredConsentError({ terms: false, privacy: true }) ?? "", /이용약관/);
  assert.match(requiredConsentError({ terms: true, privacy: false }) ?? "", /개인정보/);
  assert.match(requiredConsentError({ terms: false, privacy: false }) ?? "", /이용약관과 개인정보/);
});

test("서버가 받은 값은 true 만 체크로 읽는다", () => {
  assert.deepEqual(parseConsentChoices(null), NO_CHOICES);
  assert.deepEqual(parseConsentChoices("x"), NO_CHOICES);
  assert.deepEqual(parseConsentChoices({ terms: "true", privacy: 1, marketing: true }), { ...NO_CHOICES, marketing: true });
  assert.deepEqual(parseConsentChoices({ terms: true, privacy: true, ai: true, location: true }), {
    terms: true,
    privacy: true,
    marketing: false,
    ai: true,
    location: true,
  });
});

test("이미 동의한 선택 항목은 보이지 않고, 저장도 보인 항목 가운데 체크한 것만", () => {
  const shown = optionalConsentsToShow({ marketingConsent: true, aiConsentAt: null, locationConsentAt: undefined });
  assert.deepEqual(shown, { marketing: false, ai: true, location: true });
  const all = setAllConsents(shown, true);
  assert.deepEqual(all, { terms: true, privacy: true, marketing: false, ai: true, location: true });
  assert.equal(allConsentsChecked(shown, all), true);
  assert.equal(allConsentsChecked(shown, { ...all, location: false }), false);
  assert.equal(allConsentsChecked(shown, { ...all, terms: false }), false);
  // 안 보인 항목은 체크 값이 와도 저장하지 않는다
  assert.deepEqual(optionalConsentsToSave(shown, { ...all, marketing: true }), { marketing: false, ai: true, location: true });
  assert.deepEqual(setAllConsents(shown, false), NO_CHOICES);
});
