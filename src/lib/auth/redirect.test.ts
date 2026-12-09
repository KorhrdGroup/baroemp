import { test } from "node:test";
import assert from "node:assert/strict";
import { afterLoginPath, isProtectedPath, newMemberLandingPath } from "./redirect";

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
  assert.equal(newMemberLandingPath(WEB), "/onboarding/profile?welcome=1&consent=1&next=/mypage");
  assert.equal(newMemberLandingPath(APP), "/onboarding/profile?welcome=1&consent=1&next=/");
  assert.equal(newMemberLandingPath(APP, "/"), "/onboarding/profile?welcome=1&consent=1&next=/");
  assert.equal(
    newMemberLandingPath(APP, "/jobs/1?a=b&c=d"),
    "/onboarding/profile?welcome=1&consent=1&next=%2Fjobs%2F1%3Fa%3Db%26c%3Dd",
  );
});

test("앱: 돌아가는 주소로 로그인 화면을 우회하지 못한다", () => {
  for (const next of ["/./login", "/jobs/../login", "/%6Cogin", "/%6Cogin/%", "/%61uth/callback/kakao%"]) {
    assert.equal(afterLoginPath(APP, next), "/");
  }
  assert.equal(afterLoginPath(APP, "/jobs/../mypage"), "/jobs/../mypage");
});

test("사장님 보드: 웹도 로그인 뒤 보드로 돌아간다(다른 화면은 지금처럼 마이페이지)", () => {
  assert.equal(afterLoginPath(WEB, "/employer"), "/employer");
  assert.equal(afterLoginPath(WEB, "/employer/register"), "/employer/register");
  assert.equal(afterLoginPath(WEB, "/employer/jobs/1/applicants?a=2"), "/employer/jobs/1/applicants?a=2");
  assert.equal(afterLoginPath(APP, "/employer"), "/employer");
  // 이름만 비슷하거나 우회한 주소는 사장님 보드로 치지 않는다
  assert.equal(afterLoginPath(WEB, "/employers"), "/mypage");
  assert.equal(afterLoginPath(WEB, "//evil.com/employer"), "/mypage");
  assert.equal(afterLoginPath(WEB, "/employer/../login"), "/mypage");
});

test("사장님 보드로 가려다 가입하면 구직자 온보딩 없이 바로 보드로", () => {
  assert.equal(newMemberLandingPath(WEB, "/employer"), "/employer");
  assert.equal(newMemberLandingPath(APP, "/employer/register"), "/employer/register");
  assert.equal(newMemberLandingPath(WEB, "/jobs/1"), "/onboarding/profile?welcome=1&consent=1&next=%2Fjobs%2F1");
});

test("사장님 보드 첫 화면만 로그인 없이 열고, 그 아래는 그대로 막는다", () => {
  assert.equal(isProtectedPath("/employer"), false);
  assert.equal(isProtectedPath("/employer/register"), true);
  assert.equal(isProtectedPath("/employer/jobs/new"), true);
});

test("마지막에 사장님 공간에 있던 회원은 웹 로그인 뒤 사장님 보드로(앱은 그대로 홈)", () => {
  assert.equal(afterLoginPath(WEB, "", "employer"), "/employer");
  assert.equal(afterLoginPath(WEB, "/jobs/123", "employer"), "/employer");
  assert.equal(afterLoginPath(WEB, "/employer/jobs/new", "employer"), "/employer/jobs/new");
  assert.equal(afterLoginPath(WEB, "/jobs/123", "seeker"), "/mypage");
  assert.equal(afterLoginPath(WEB, "/jobs/123", "아무거나"), "/mypage");
  assert.equal(afterLoginPath(APP, "", "employer"), "/");
  assert.equal(afterLoginPath(WEB, "//evil.com", "employer"), "/employer");
});
