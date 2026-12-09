import assert from "node:assert/strict";
import test from "node:test";
import { PULL_MAX, PULL_TRIGGER, pullAllowedPath, pullDistance, pullIntent, pullReleased } from "./pull-refresh";

test("당김 거리: 손가락의 절반만 따라가고 PULL_MAX 에서 멈춘다", () => {
  assert.equal(pullDistance(0), 0);
  assert.equal(pullDistance(-30), 0);
  assert.equal(pullDistance(Number.NaN), 0);
  assert.equal(pullDistance(100), 50);
  assert.equal(pullDistance(10_000), PULL_MAX);
});

test("당기기 판단: 조금 움직이면 아직 모른다", () => {
  assert.equal(pullIntent(2, 5), null);
});

test("당기기 판단: 아래로 곧게 내리면 당기기", () => {
  assert.equal(pullIntent(3, 20), "pull");
});

test("당기기 판단: 옆으로 더 가면(밀어서 뒤로 가기) 당기기가 아니다", () => {
  assert.equal(pullIntent(30, 20), "cancel");
  assert.equal(pullIntent(-30, 10), "cancel");
});

test("당기기 판단: 위로 밀면(평소 스크롤) 당기기가 아니다", () => {
  assert.equal(pullIntent(0, -20), "cancel");
});

test("놓았을 때: PULL_TRIGGER 이상이면 새로고침, 덜 당기면 제자리", () => {
  assert.equal(pullReleased(PULL_TRIGGER), true);
  assert.equal(pullReleased(PULL_TRIGGER - 1), false);
  // 손가락으로 약 144px 넘게 내려야 새로고침(절반만 따라가므로)
  assert.equal(pullReleased(pullDistance(PULL_TRIGGER * 2)), true);
  assert.equal(pullReleased(pullDistance(PULL_TRIGGER * 2 - 2)), false);
});

test("입력 화면에서는 당겨서 새로고침을 하지 않는다", () => {
  for (const p of [
    "/resume/new",
    "/resume/abc/edit",
    "/cover-letter/new",
    "/cover-letter/abc/edit",
    "/assessment",
    "/assessment/ai",
    "/assessment/s1",
    "/consulting",
    "/mypage/points/use",
    "/jobs/123/apply",
    "/employer/register",
    "/employer/jobs/new",
    "/employer/jobs/9/edit",
    "/onboarding/profile",
    "/mypage/account",
    "/mypage/profile",
    "/jobs/123/report",
    "/signup",
    "/find-id",
    "/find-password",
    "/login",
  ]) {
    assert.equal(pullAllowedPath(p), false, p);
  }
  for (const p of ["/", "/jobs", "/jobs/123", "/support", "/mypage", "/mypage/points", "/resume", "/assessment/result/s1", "/employer", "/terms"]) {
    assert.equal(pullAllowedPath(p), true, p);
  }
});
