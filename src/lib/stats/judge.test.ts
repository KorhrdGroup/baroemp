import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, fillTone, formatDelta, formatValue, isSmallSample, rateTone, trendTone } from "./judge";

test("compare: 증가 · 감소 · 같음 · 새로 생김 · 비교 없음", () => {
  assert.deepEqual(compare(8, 5), { diff: 3, pct: 60, direction: "up", isNew: false });
  assert.deepEqual(compare(5, 7), { diff: -2, pct: -29, direction: "down", isNew: false });
  assert.deepEqual(compare(2, 2), { diff: 0, pct: 0, direction: "same", isNew: false });
  assert.deepEqual(compare(3, 0), { diff: 3, pct: null, direction: "up", isNew: true });
  assert.equal(compare(3, null), null);
});

test("formatDelta: 사람 수와 % 같이", () => {
  assert.equal(formatDelta(compare(8, 5), "명"), "▲ 3명 (60%)");
  assert.equal(formatDelta(compare(5, 7), "명"), "▼ 2명 (29%)");
  assert.equal(formatDelta(compare(3, 0), "명"), "▲ 3명 (새로 생김)");
  assert.equal(formatDelta(compare(2, 2), "건"), "지난 기간과 같음");
  assert.equal(formatDelta(null, "명"), "");
  assert.equal(formatDelta(compare(5, 9), "", "hours"), "▼ 4시간 (44%)");
  // 비율끼리의 차이는 %p (19% → 38% 는 "19% 늘었다"가 아니라 "19%p")
  assert.equal(formatDelta(compare(38, 19), "", "percent"), "▲ 19%p (100%)");
  // 반올림하면 0 이 되는 차이는 "늘었다"고 하지 않는다 (2.2개 → 2.5개, 19.1% → 19.4%)
  assert.equal(formatDelta(compare(2.5, 2.2), "개"), "지난 기간과 비슷함");
  assert.equal(formatDelta(compare(19.4, 19.1), "", "percent"), "지난 기간과 비슷함");
  assert.equal(formatDelta(compare(0.8, 0.7), "", "minutes"), "▲ 6초 (14%)");
});

test("trendTone: 줄어야 좋은 지표는 반대로", () => {
  assert.equal(trendTone(compare(8, 5), "up"), "good");
  assert.equal(trendTone(compare(8, 5), "down"), "bad");
  assert.equal(trendTone(compare(2, 2), "up"), "neutral");
  assert.equal(trendTone(null, "up"), "neutral");
});

test("표본 부족 · 비율 색 기준", () => {
  assert.equal(isSmallSample(9), true);
  assert.equal(isSmallSample(10), false);
  assert.equal(rateTone(50), "good");
  assert.equal(rateTone(30), "warn");
  assert.equal(rateTone(29), "bad");
  assert.equal(fillTone(60), "good");
  assert.equal(fillTone(20), "warn");
  assert.equal(fillTone(19), "bad");
});

test("formatValue: 단위 바꾸기", () => {
  assert.equal(formatValue(0.5, "hours"), "30분");
  assert.equal(formatValue(5.2, "hours"), "5시간");
  assert.equal(formatValue(50, "hours"), "2.1일");
  assert.equal(formatValue(1234, "count"), "1,234");
  assert.equal(formatValue(6.4, "minutes"), "6분");
  assert.equal(formatValue(2.5, "days"), "2.5일");
  assert.equal(formatValue(33, "percent"), "33%");
  assert.equal(formatValue(0.7, "minutes"), "42초");
  assert.equal(formatValue(0.1, "days"), "2시간");
  assert.equal(formatValue(0.01, "days"), "1시간 미만");
});

test("경계값: 60분 · 60초 · 24시간으로 나오지 않는다, 같으면 새로 생김도 아니다", () => {
  assert.equal(formatValue(0.999, "hours"), "1시간");
  assert.equal(formatValue(0.999, "minutes"), "1분");
  assert.equal(formatValue(0.9999, "days"), "1일");
  assert.equal(compare(0.04, 0)?.isNew, false);
  assert.equal(formatDelta(compare(100.4, 100), "", "percent"), "지난 기간과 비슷함");
});
