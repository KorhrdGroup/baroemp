import { test } from "node:test";
import assert from "node:assert/strict";
import { statsPeriod } from "./period";

test("30일: 한국 자정부터, 비교 기간은 바로 앞 같은 길이", () => {
  const now = new Date("2026-12-03T03:00:00Z"); // 한국 12:00
  const p = statsPeriod(30, now);
  assert.equal(p.since.toISOString(), "2026-11-03T15:00:00.000Z"); // 한국 11-04 00:00
  assert.equal(p.until.toISOString(), now.toISOString());
  assert.equal(p.prevUntil.toISOString(), p.since.toISOString());
  assert.equal(p.prevSince.getTime(), p.since.getTime() - (now.getTime() - p.since.getTime()));
});

test("한국 자정 직후(UTC 전날 15:30)도 한국 날짜 기준", () => {
  const now = new Date("2026-12-02T15:30:00Z"); // 한국 12-03 00:30
  const p = statsPeriod(1, now);
  assert.equal(p.since.toISOString(), "2026-12-02T15:00:00.000Z"); // 한국 12-03 00:00
});
