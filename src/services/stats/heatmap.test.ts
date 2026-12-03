import { test } from "node:test";
import assert from "node:assert/strict";
import { heatmapHours, toHeatmap } from "./heatmap";

test("요일(월~일) × 시간 칸, 빈 칸은 0, 상위 3칸", () => {
  const h = toHeatmap(
    [
      { dow: 4, hour: 14, people: 10 },
      { dow: 5, hour: 14, people: 9 },
      { dow: 4, hour: 20, people: 9 },
      { dow: 1, hour: 9, people: 1 },
    ],
    [9, 14, 20],
  );
  assert.deepEqual(h.yLabels, ["월", "화", "수", "목", "금", "토", "일"]);
  assert.deepEqual(h.xLabels, ["9", "14", "20"]);
  assert.equal(h.cells[3][1], 10); // 목 14시
  assert.equal(h.cells[0][0], 1);
  assert.equal(h.cells[6][2], 0);
  assert.deepEqual(
    h.top.map((t) => [t.dow, t.hour]),
    [
      [4, 14],
      [5, 14],
      [4, 20],
    ],
  );
});

test("기본 시간은 6~23시, 새벽 기록이 있으면 그 시간도 넣는다", () => {
  assert.deepEqual(heatmapHours([]), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  assert.deepEqual(heatmapHours([{ dow: 1, hour: 2, people: 1 }]).slice(0, 2), [2, 6]);
});

test("범위 밖 시간 · 0명 칸은 상위에 넣지 않는다", () => {
  const h = toHeatmap([{ dow: 1, hour: 3, people: 5 }], [9]);
  assert.equal(h.top.length, 0);
});

test("0~23 밖의 시간은 칸을 만들지 않는다", () => {
  const h = toHeatmap([
    { dow: 1, hour: 24, people: 9 },
    { dow: 1, hour: -1, people: 9 },
  ]);
  assert.ok(!h.xLabels.includes("24") && !h.xLabels.includes("-1"));
  assert.equal(h.top.length, 0);
});
