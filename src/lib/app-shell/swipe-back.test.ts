import { test } from "node:test";
import assert from "node:assert/strict";
import { isHorizontalRightSwipe, isSwipeBack } from "./swipe-back";

test("판 밀어 뒤로: 오른쪽으로 충분히 밀었을 때만", () => {
  assert.equal(isSwipeBack(100, 10, 600), true);
  assert.equal(isSwipeBack(60, 5, 200), true); // 짧지만 빠르게
  assert.equal(isSwipeBack(60, 5, 600), false); // 짧고 느림
  assert.equal(isSwipeBack(-120, 0, 200), false); // 왼쪽
  assert.equal(isSwipeBack(100, 80, 300), false); // 대각선(세로 스크롤에 가까움)
});

test("첫 움직임: 오른쪽 가로만 밀기로 본다", () => {
  assert.equal(isHorizontalRightSwipe(15, 3), true);
  assert.equal(isHorizontalRightSwipe(-15, 3), false);
  assert.equal(isHorizontalRightSwipe(8, 12), false);
});
