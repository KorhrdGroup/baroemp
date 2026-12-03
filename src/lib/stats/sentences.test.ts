import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSummary } from "./sentences";

test("나쁨 > 영업 기회 > 좋음 > 그대로, 같은 등급은 크기 순", () => {
  const picked = pickSummary([
    { text: "좋음 작음", severity: "good", magnitude: 10 },
    { text: "나쁨", severity: "bad", magnitude: 5 },
    { text: "기회", severity: "opportunity", magnitude: 3 },
    { text: "좋음 큼", severity: "good", magnitude: 60 },
  ]);
  assert.deepEqual(
    picked.map((c) => c.text),
    ["나쁨", "기회", "좋음 큼"],
  );
});

test("사람이 10명 미만인 후보는 빼지 않고 뒤로 보낸다", () => {
  const picked = pickSummary([
    { text: "작은 표본", severity: "bad", magnitude: 99, sampleSize: 3 },
    { text: "충분", severity: "good", magnitude: 1, sampleSize: 30 },
  ]);
  assert.deepEqual(
    picked.map((c) => c.text),
    ["충분", "작은 표본"],
  );
  assert.equal(pickSummary([{ text: "a", severity: "good", magnitude: 1 }], 3).length, 1);
});

test("크기가 NaN 인 후보가 있어도 나머지 순서가 흔들리지 않는다", () => {
  const picked = pickSummary([
    { text: "a", severity: "bad", magnitude: Number.NaN },
    { text: "b", severity: "bad", magnitude: 5 },
    { text: "c", severity: "bad", magnitude: 9 },
  ]);
  assert.deepEqual(picked.map((c) => c.text), ["c", "b", "a"]);
});
