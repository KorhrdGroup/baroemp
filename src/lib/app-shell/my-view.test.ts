import { test } from "node:test";
import assert from "node:assert/strict";
import { consultStatusView, kstMonthDay, loginMethodName, loginMethodText } from "./my-view";

test("상담 상태: 0091 의 여섯 값과 모르는 값", () => {
  assert.deepEqual(consultStatusView("new"), { label: "연락 기다리는 중", tone: "active" });
  assert.deepEqual(consultStatusView("contacted"), { label: "연락드렸어요", tone: "active" });
  assert.deepEqual(consultStatusView("scheduled"), { label: "상담 일정 잡힘", tone: "active" });
  assert.deepEqual(consultStatusView("done"), { label: "상담 완료", tone: "done" });
  assert.deepEqual(consultStatusView("cancelled"), { label: "취소됨", tone: "done" });
  assert.equal(consultStatusView("spam"), null);
  assert.deepEqual(consultStatusView("weird"), { label: "연락 기다리는 중", tone: "active" });
  // Object.prototype 이름이 상태 값으로 와도 엉뚱한 값을 돌려주지 않는다
  assert.deepEqual(consultStatusView("toString"), { label: "연락 기다리는 중", tone: "active" });
});

test("한국 날짜: UTC 아침 9시 전은 다음 날", () => {
  assert.equal(kstMonthDay("2026-12-02T15:30:00Z"), "12.03");
  assert.equal(kstMonthDay("2026-12-02T14:59:00Z"), "12.02");
  assert.equal(kstMonthDay("2026-12-31T16:00:00Z"), "01.01");
});

test("로그인 방식 줄: 소셜만, 나머지는 줄 없음", () => {
  assert.equal(loginMethodText("kakao"), "카카오로 로그인했어요");
  assert.equal(loginMethodText("naver"), "네이버로 로그인했어요");
  assert.equal(loginMethodText("apple"), "Apple로 로그인했어요");
  assert.equal(loginMethodText(undefined), null);
});

test("설정 로그인 방식: 소셜 이름, 나머지는 이메일", () => {
  assert.equal(loginMethodName("kakao"), "카카오");
  assert.equal(loginMethodName("apple"), "Apple");
  assert.equal(loginMethodName(undefined), "이메일");
});
