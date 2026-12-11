import { test } from "node:test";
import assert from "node:assert/strict";
import { decorateAdPush, isAdQuietHour } from "./ad-push-rules";

test("isAdQuietHour: 한국 시간 21시 ~ 다음 날 8시 전만 막는다", () => {
  assert.equal(isAdQuietHour(new Date("2026-12-11T11:59:00Z")), false); // 20:59 KST
  assert.equal(isAdQuietHour(new Date("2026-12-11T12:00:00Z")), true); // 21:00 KST
  assert.equal(isAdQuietHour(new Date("2026-12-11T15:00:00Z")), true); // 00:00 KST
  assert.equal(isAdQuietHour(new Date("2026-12-11T22:59:00Z")), true); // 07:59 KST
  assert.equal(isAdQuietHour(new Date("2026-12-11T23:00:00Z")), false); // 08:00 KST
  assert.equal(isAdQuietHour(new Date("2026-12-12T03:00:00Z")), false); // 12:00 KST
});

test("decorateAdPush: (광고)를 한 번만 붙이고 수신 거부 줄을 단다", () => {
  assert.deepEqual(decorateAdPush("겨울 교육 안내", "내용"), {
    title: "(광고) 겨울 교육 안내",
    body: "내용\n수신 거부: 앱 › 마이 › 알림 › 교육 · 이벤트 소식 끄기",
  });
  assert.equal(decorateAdPush("(광고) 이미 붙임", "x").title, "(광고) 이미 붙임");
});
