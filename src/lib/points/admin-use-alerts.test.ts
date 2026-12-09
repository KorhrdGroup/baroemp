import { test } from "node:test";
import assert from "node:assert/strict";
import { staleUseRequestAlerts, staleUseRequestSentence } from "./admin-use-alerts";

const NOW = Date.parse("2026-12-09T03:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

test("7일 · 30일 넘은 처리 전 신청을 센다(30일 넘은 건은 7일에도 들어간다)", () => {
  const alerts = staleUseRequestAlerts([daysAgo(1), daysAgo(8), daysAgo(31), daysAgo(45)], NOW);
  assert.deepEqual(alerts, [
    { days: 30, count: 2 },
    { days: 7, count: 3 },
  ]);
  assert.equal(staleUseRequestSentence(alerts), "처리 안 된 지 30일 넘은 사용 신청 2건 · 7일 넘은 신청 3건");
});

test("딱 7일은 넘은 것이 아니다 · 없으면 문장도 없다", () => {
  const alerts = staleUseRequestAlerts([daysAgo(7), daysAgo(2)], NOW);
  assert.deepEqual(alerts, []);
  assert.equal(staleUseRequestSentence(alerts), null);
});

test("7일만 넘은 건이 있으면 그것만", () => {
  assert.equal(staleUseRequestSentence(staleUseRequestAlerts([daysAgo(10)], NOW)), "처리 안 된 지 7일 넘은 사용 신청 1건");
});

test("읽을 수 없는 시각은 뺀다", () => {
  assert.deepEqual(staleUseRequestAlerts(["oops", daysAgo(9)], NOW), [{ days: 7, count: 1 }]);
});
