import { test } from "node:test";
import assert from "node:assert/strict";
import { consultStatusView, countAppliedJobs, countDistinctJobs, kstMonthDay, loginMethodText } from "./my-view";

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
  assert.equal(kstMonthDay("2026-12-02T15:30:00Z"), "12.3");
  assert.equal(kstMonthDay("2026-12-02T14:59:00Z"), "12.2");
  assert.equal(kstMonthDay("2026-12-31T16:00:00Z"), "1.1");
});

test("지원 수: 두 기록을 합쳐 공고마다 한 번, 취소한 직접 지원은 뺀다", () => {
  assert.equal(countAppliedJobs([], []), 0);
  assert.equal(countAppliedJobs(["a", "b"], [{ jobId: "a", status: "submitted" }]), 2);
  assert.equal(countAppliedJobs(["a"], [{ jobId: "c", status: "viewed" }]), 2);
  assert.equal(countAppliedJobs([], [{ jobId: "c", status: "cancelled" }]), 0);
});

test("최근 본 공고 수: 서로 다른 공고만, 번호 없는 기록은 뺀다", () => {
  assert.equal(countDistinctJobs([]), 0);
  assert.equal(countDistinctJobs(["a", "a", "b", null, ""]), 2);
});

test("로그인 방식 줄: 소셜만, 나머지는 줄 없음", () => {
  assert.equal(loginMethodText("kakao"), "카카오로 로그인했어요");
  assert.equal(loginMethodText("naver"), "네이버로 로그인했어요");
  assert.equal(loginMethodText("apple"), "Apple로 로그인했어요");
  assert.equal(loginMethodText(undefined), null);
});
