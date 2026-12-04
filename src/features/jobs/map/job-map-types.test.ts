import { test } from "node:test";
import assert from "node:assert/strict";
import { cellSize, formatDistance, pinPay } from "./job-map-types";

test("핀 급여: 월급 · 연봉은 만원, 시급은 원, 일급은 소수 한 자리 만원", () => {
  assert.deepEqual(pinPay({ salaryType: "monthly", salaryMin: 2500000, salaryMax: 0 }), ["월급", "250만원"]);
  assert.deepEqual(pinPay({ salaryType: "hourly", salaryMin: 10320, salaryMax: 12000 }), ["시급", "10,320원"]);
  assert.deepEqual(pinPay({ salaryType: "annual", salaryMin: 32000000, salaryMax: null }), ["연봉", "3,200만원"]);
  assert.deepEqual(pinPay({ salaryType: "daily", salaryMin: 125000, salaryMax: null }), ["일급", "12.5만원"]);
});

test("핀 급여: 하한이 없으면 상한, 둘 다 없거나 종류를 모르면 null", () => {
  assert.deepEqual(pinPay({ salaryType: "monthly", salaryMin: 0, salaryMax: 3000000 }), ["월급", "300만원"]);
  assert.equal(pinPay({ salaryType: "monthly", salaryMin: null, salaryMax: 0 }), null);
  assert.equal(pinPay({ salaryType: null, salaryMin: 2500000, salaryMax: null }), null);
});

test("거리 표시", () => {
  assert.equal(formatDistance(0), "10m");
  assert.equal(formatDistance(354), "350m");
  assert.equal(formatDistance(1234), "1.2km");
  assert.equal(formatDistance(23456), "23km");
  assert.equal(formatDistance(null), null);
});

test("묶음 칸 크기는 화면 폭 88px 만큼의 경도", () => {
  assert.ok(Math.abs(cellSize(0.36, 360) - 0.088) < 1e-9);
  assert.equal(cellSize(0, 360), 0.01);
  assert.ok(cellSize(0.000001, 400) >= 0.00005);
});
