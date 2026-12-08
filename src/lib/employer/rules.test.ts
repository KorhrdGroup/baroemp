import { test } from "node:test";
import assert from "node:assert/strict";
import { canApply, shouldAutoHide, shouldNotifyEmployer, snapshotPurgeAfter } from "./rules";

const NOW = new Date("2026-12-08T03:00:00Z");

test("같은 공고 문자는 10분에 한 번", () => {
  assert.equal(shouldNotifyEmployer(null, NOW), true);
  assert.equal(shouldNotifyEmployer("2026-12-08T02:55:00Z", NOW), false);
  assert.equal(shouldNotifyEmployer("2026-12-08T02:50:00Z", NOW), true);
});

test("신고 3건부터 숨김", () => {
  assert.equal(shouldAutoHide(2), false);
  assert.equal(shouldAutoHide(3), true);
});

test("사본 삭제일 = 마감일 + 183일, 마감일 없으면 오늘 + 183일", () => {
  assert.equal(snapshotPurgeAfter("2026-12-31T00:00:00.000Z", NOW), "2027-07-02T00:00:00.000Z");
  assert.equal(snapshotPurgeAfter(null, NOW), "2027-06-09T03:00:00.000Z");
});

test("지원 가능: 사장님 글 · 게시 중 · 숨김 아님 · 마감 전(마감일 당일 포함)", () => {
  const ok = { isActive: true, hiddenReason: null, applyDeadline: "2026-12-08T00:00:00.000Z", externalSource: "employer_board" };
  assert.equal(canApply(ok, NOW), true);
  assert.equal(canApply({ ...ok, isActive: false }, NOW), false);
  assert.equal(canApply({ ...ok, hiddenReason: "reports" }, NOW), false);
  assert.equal(canApply({ ...ok, applyDeadline: "2026-12-07T00:00:00.000Z" }, NOW), false);
  assert.equal(canApply({ ...ok, externalSource: "work24" }, NOW), false);
});

test("한국 날짜가 바뀌면 전날 마감 공고는 지원 불가", () => {
  const job = { isActive: true, hiddenReason: null, applyDeadline: "2026-12-08T00:00:00.000Z", externalSource: "employer_board" };
  assert.equal(canApply(job, new Date("2026-12-08T14:59:00Z")), true);
  assert.equal(canApply(job, new Date("2026-12-08T15:30:00Z")), false);
});
