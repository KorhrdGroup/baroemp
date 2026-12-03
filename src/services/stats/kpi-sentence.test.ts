import { test } from "node:test";
import assert from "node:assert/strict";
import { kpiSentence } from "./kpi-sentence";

test("반올림하면 0 인 차이는 문장을 만들지 않는다", () => {
  assert.equal(
    kpiSentence({ key: "s", label: "보는 화면", unit: "개", current: 2.5, previous: 2.2, goodWhen: "up" }, "직전 30일"),
    null,
  );
});

test("사람 수 카드는 표본 크기를 사람 수로, 시간 · 비율 카드는 부르는 쪽에 맡긴다", () => {
  const count = kpiSentence({ key: "a", label: "새로 가입", unit: "명", current: 8, previous: 3, goodWhen: "up" }, "직전 30일");
  assert.equal(count?.text, "새로 가입 8명, 직전 30일보다 5명 늘었어요.");
  assert.equal(count?.sampleSize, 8);
  const share = kpiSentence(
    { key: "b", label: "앱으로 들어온 방문", unit: "", current: 40, previous: 19, goodWhen: "up", format: "percent" },
    "직전 30일",
  );
  assert.equal(share?.text, "앱으로 들어온 방문 40%, 직전 30일보다 21%p 늘었어요.");
  assert.equal(share?.sampleSize, undefined);
});
