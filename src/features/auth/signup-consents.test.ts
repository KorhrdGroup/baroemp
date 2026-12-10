import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  allSignupConsentsChecked,
  isConsentChecked,
  parseAiConsentSource,
  readSignupConsents,
  setAllSignupConsents,
} from "./signup-consents";
import { validateSignup } from "./signup-validation";

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return (name: string) => fd.get(name);
}

test("isConsentChecked: on · true 만 체크, 빈 값 · 그 밖은 아님", () => {
  assert.equal(isConsentChecked("on"), true);
  assert.equal(isConsentChecked("true"), true);
  assert.equal(isConsentChecked(""), false);
  assert.equal(isConsentChecked("off"), false);
  assert.equal(isConsentChecked(null), false);
  assert.equal(isConsentChecked(undefined), false);
});

test("readSignupConsents: 네 동의를 따로 읽는다(이용약관은 termsConsent, AI 는 aiConsent)", () => {
  assert.deepEqual(readSignupConsents(form({ termsConsent: "on", privacyConsent: "on", marketingConsent: "", aiConsent: "on" })), {
    terms: true,
    privacy: true,
    marketing: false,
    ai: true,
  });
  // 옛 화면(termsConsent · aiConsent 칸 없음)에서 와도 이용약관 · AI 는 미동의 → 가입 검증에서 이용약관이 막힌다
  assert.deepEqual(readSignupConsents(form({ privacyConsent: "on", marketingConsent: "on" })), {
    terms: false,
    privacy: true,
    marketing: true,
    ai: false,
  });
});

test("약관 전체 동의: 넷 다 체크일 때만 켜져 보이고, 누르면 넷 다 같은 값", () => {
  assert.equal(allSignupConsentsChecked({ terms: true, privacy: true, marketing: true, ai: false }), false);
  assert.equal(allSignupConsentsChecked({ terms: false, privacy: true, marketing: true, ai: true }), false);
  assert.equal(allSignupConsentsChecked({ terms: true, privacy: true, marketing: true, ai: true }), true);
  assert.deepEqual(setAllSignupConsents(true), { terms: true, privacy: true, marketing: true, ai: true });
  assert.deepEqual(setAllSignupConsents(false), { terms: false, privacy: false, marketing: false, ai: false });
});

test("AI 동의는 선택 — 거부해도 가입 검증을 통과한다(검증 항목에 없음)", () => {
  const errors = validateSignup({
    name: "홍길동",
    email: "a@b.co",
    password: "abcd1234",
    passwordConfirm: "abcd1234",
    phone: "010-1234-5678",
    termsConsent: true,
    privacyConsent: true,
  });
  assert.deepEqual(errors, {});
});

test("가입 검증: [필수] 이용약관 · 개인정보 둘 다 있어야 통과", () => {
  const base = {
    name: "홍길동",
    email: "a@b.co",
    password: "abcd1234",
    passwordConfirm: "abcd1234",
    phone: "010-1234-5678",
  };
  assert.deepEqual(Object.keys(validateSignup({ ...base, termsConsent: false, privacyConsent: true })), ["termsConsent"]);
  assert.deepEqual(Object.keys(validateSignup({ ...base, termsConsent: true, privacyConsent: false })), ["privacyConsent"]);
  assert.deepEqual(Object.keys(validateSignup({ ...base, termsConsent: false, privacyConsent: false })).sort(), [
    "privacyConsent",
    "termsConsent",
  ]);
});

test("parseAiConsentSource: 허용 목록만 통과", () => {
  assert.equal(parseAiConsentSource("signup"), "signup");
  assert.equal(parseAiConsentSource("social_signup"), "social_signup");
  assert.equal(parseAiConsentSource("consent"), "consent");
  assert.equal(parseAiConsentSource("admin"), undefined);
  assert.equal(parseAiConsentSource(undefined), undefined);
  assert.equal(parseAiConsentSource({ toString: () => "signup" }), undefined);
});

/* 가입 액션이 Mock · 실제 두 경로 모두에서 AI 동의를 저장하는지 소스로 확인한다(실제 가입은 운영 DB 라 돌리지 않는다). */
test("signUpAction: aiConsent 이면 Mock · Supabase 두 경로 모두 저장, 실패해도 가입은 막지 않는다", () => {
  const src = readFileSync(path.join(__dirname, "auth-actions.ts"), "utf8");
  const start = src.indexOf("export async function signUpAction(");
  const end = src.indexOf("\nexport async function signInAction(");
  const body = src.slice(start, end);
  assert.equal(body.split("if (aiConsent) await saveSignupAiConsent(").length - 1, 2);
  // 실제 경로: 프로필을 확인(ensureUserProfile)한 뒤에 저장
  assert.ok(body.indexOf("await ensureUserProfile(") < body.lastIndexOf("saveSignupAiConsent("));
  const helper = src.slice(src.indexOf("async function saveSignupAiConsent("), src.indexOf("export interface SignUpFormState"));
  assert.match(helper, /try \{\s*await grantAiConsent\(userId, \{ source: "signup" \}\);\s*\} catch/);
});

/* 이용약관 · 개인정보 동의 시각(0121 새 칸)도 두 경로 모두에서 적고, 실패해도 가입은 막지 않는다. */
test("signUpAction: 이용약관 · 개인정보 동의 시각을 Mock · Supabase 두 경로 모두 저장(ensureUserProfile 뒤)", () => {
  const src = readFileSync(path.join(__dirname, "auth-actions.ts"), "utf8");
  const body = src.slice(src.indexOf("export async function signUpAction("), src.indexOf("\nexport async function signInAction("));
  assert.equal(body.split("await saveSignupAgreements(").length - 1, 2);
  assert.ok(body.indexOf("await ensureUserProfile(") < body.lastIndexOf("saveSignupAgreements("));
  assert.match(body, /termsConsent,\s*privacyConsent,/);
  const helper = src.slice(src.indexOf("async function saveSignupAgreements("), src.indexOf("export interface SignUpFormState"));
  assert.match(helper, /termsAgreedAt: agreedAt/);
  assert.match(helper, /privacyAgreedAt: agreedAt/);
  assert.match(helper, /\} catch/);
});
