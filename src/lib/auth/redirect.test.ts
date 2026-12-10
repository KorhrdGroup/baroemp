import { test } from "node:test";
import assert from "node:assert/strict";
import { afterLoginPath, newMemberLandingPath, newMemberOnboardingPath, sanitizeNextPath } from "./redirect";

const APP = "Mozilla/5.0 (iPhone) AppleWebKit BaroJobApp/1.4";
const WEB = "Mozilla/5.0 (iPhone) AppleWebKit Safari";

test("로그인 뒤: 웹은 next 가 있어도 늘 마이페이지(지금 규칙 그대로)", () => {
  assert.equal(afterLoginPath(WEB, "/jobs/123"), "/mypage");
  assert.equal(afterLoginPath(WEB, ""), "/mypage");
  assert.equal(afterLoginPath(null, "/jobs/123"), "/mypage");
});

test("로그인 뒤: 앱은 next 가 있으면 그 화면, 없으면 홈", () => {
  assert.equal(afterLoginPath(APP, "/jobs/123?tab=a"), "/jobs/123?tab=a");
  assert.equal(afterLoginPath(APP, "/mypage"), "/mypage");
  assert.equal(afterLoginPath(APP, "/jobs?keyword=요양"), "/jobs?keyword=요양");
  assert.equal(afterLoginPath(APP, ""), "/");
  assert.equal(afterLoginPath(APP, null), "/");
  assert.equal(afterLoginPath(APP, undefined), "/");
});

test("로그인 뒤: 앱도 바깥 주소 · 우회 주소는 홈으로(열린 리다이렉트 없음)", () => {
  for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "/%2F%2Fevil.com", "/%5Cevil.com", "javascript:alert(1)", "/\tevil", "evil.com"]) {
    assert.equal(afterLoginPath(APP, bad), "/", bad);
  }
});

test("로그인 뒤: 로그인 · 가입 · 처리 주소로는 되돌아가지 않는다", () => {
  for (const loop of ["/login", "/login?next=/x", "/signup", "/find-id", "/find-password", "/auth/login/kakao?next=/", "/api/auth/kakao/native"]) {
    assert.equal(afterLoginPath(APP, loop), "/", loop);
  }
  // 이름만 비슷한 화면은 막지 않는다
  assert.equal(afterLoginPath(APP, "/loginx"), "/loginx");
});

test("새 회원 온보딩: 기본 자리는 지금과 같은 주소, 보던 화면은 인코딩해 넘긴다", () => {
  assert.equal(newMemberOnboardingPath(WEB), "/onboarding/profile?welcome=1&consent=1&next=/mypage");
  assert.equal(newMemberOnboardingPath(APP), "/onboarding/profile?welcome=1&consent=1&next=/");
  assert.equal(newMemberOnboardingPath(APP, "/"), "/onboarding/profile?welcome=1&consent=1&next=/");
  assert.equal(
    newMemberOnboardingPath(APP, "/jobs/1?a=b&c=d"),
    "/onboarding/profile?welcome=1&consent=1&next=%2Fjobs%2F1%3Fa%3Db%26c%3Dd",
  );
});

test("새 소셜 회원: 필수 동의 화면(/consent)을 먼저 거치고, 다음 자리는 온보딩(한 번 더 인코딩)", () => {
  for (const [ua, next] of [
    [WEB, undefined],
    [APP, undefined],
    [APP, "/jobs/1?a=b&c=d"],
  ] as const) {
    const path = newMemberLandingPath(ua, next);
    assert.ok(path.startsWith("/consent?next="), path);
    const back = new URL(path, "https://x.invalid").searchParams.get("next");
    assert.equal(back, newMemberOnboardingPath(ua, next));
    // 동의 화면이 next 를 그대로 받아 쓸 수 있다(우리 사이트 안 주소)
    assert.equal(sanitizeNextPath(back), back);
  }
});

test("앱: 돌아가는 주소로 로그인 화면을 우회하지 못한다", () => {
  for (const next of ["/./login", "/jobs/../login", "/%6Cogin", "/%6Cogin/%", "/%61uth/callback/kakao%"]) {
    assert.equal(afterLoginPath(APP, next), "/");
  }
  assert.equal(afterLoginPath(APP, "/jobs/../mypage"), "/jobs/../mypage");
});

test("isProtectedPath: 앱 손님은 지원금 상세 · 공고 상세만 열린다(결과 · 웹은 그대로 로그인)", async () => {
  const { isProtectedPath } = await import("./redirect");
  assert.equal(isProtectedPath("/benefits"), false);
  assert.equal(isProtectedPath("/benefits/abc-123"), true);
  assert.equal(isProtectedPath("/benefits/abc-123", { app: true }), false);
  assert.equal(isProtectedPath("/benefits/abc-123/", { app: true }), false);
  assert.equal(isProtectedPath("/benefits/result", { app: true }), true);
  assert.equal(isProtectedPath("/benefits/result/", { app: true }), true);
  assert.equal(isProtectedPath("/benefits/abc-123/"), true);
  assert.equal(isProtectedPath("/benefits/result/s1", { app: true }), true);
  assert.equal(isProtectedPath("/benefits/a/b", { app: true }), true);
  // 공고 상세(12/9 6차): 앱 손님은 보고, 바로 지원 · 신고는 로그인. 웹은 그대로 로그인
  assert.equal(isProtectedPath("/jobs/123", { app: true }), false);
  assert.equal(isProtectedPath("/jobs/123/", { app: true }), false);
  assert.equal(isProtectedPath("/jobs/123"), true);
  assert.equal(isProtectedPath("/jobs/123/apply", { app: true }), true);
  assert.equal(isProtectedPath("/jobs/123/report", { app: true }), true);
  assert.equal(isProtectedPath("/jobs/map", { app: true }), false);
  assert.equal(isProtectedPath("/mypage", { app: true }), true);
});
