import { test } from "node:test";
import assert from "node:assert/strict";
import { canRequestDeadlineNotice, deadlineDaysLeft, summarizeExpiring } from "./kakao-notice-rules";

const now = new Date("2026-12-17T01:30:00Z"); // 한국 10:30

test("마감까지 남은 날은 한국 날짜로 센다", () => {
  assert.equal(deadlineDaysLeft("2026-12-20", now), 3);
  assert.equal(deadlineDaysLeft("2026-12-17T14:59:59Z", now), 0); // 한국 17일 23:59
  assert.equal(deadlineDaysLeft("2026-12-17T15:00:00Z", now), 1); // 한국 18일 0시
  assert.equal(deadlineDaysLeft("2026-12-16", now), -1);
  assert.equal(deadlineDaysLeft(null, now), null);
  assert.equal(deadlineDaysLeft("상시", now), null);
});

test("오늘 마감 · 지난 공고 · 상시채용은 마감 알림을 신청할 수 없다", () => {
  assert.equal(canRequestDeadlineNotice("2026-12-17", now), false);
  assert.equal(canRequestDeadlineNotice("2026-12-18", now), true);
  assert.equal(canRequestDeadlineNotice(undefined, now), false);
});

test("소멸 예정: 30일 안의 것만 더하고 잔액은 전부, 적은 양은 뺀다", () => {
  const rows = [
    { user_id: "a", remaining: 10000, expires_at: "2027-01-10T00:00:00Z" },
    { user_id: "a", remaining: 500, expires_at: "2027-01-05T00:00:00Z" },
    { user_id: "a", remaining: 3000, expires_at: "2027-12-01T00:00:00Z" },
    { user_id: "a", remaining: 700, expires_at: "2026-12-01T00:00:00Z" },
    { user_id: "b", remaining: 900, expires_at: "2027-01-05T00:00:00Z" },
    { user_id: "c", remaining: 5000, expires_at: null },
  ];
  const [a, ...rest] = summarizeExpiring(rows, now);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.userId, a.expiring, a.balance], ["a", 10500, 13500]);
  assert.equal(a.firstAt.toISOString(), "2027-01-05T00:00:00.000Z");
  assert.equal(a.lastAt.toISOString(), "2027-01-10T00:00:00.000Z");
});

test("다음 안내 전에 사라질 포인트까지 한 번에 적는다", () => {
  const row = (remaining: number, expires_at: string) => ({ user_id: "a", remaining, expires_at });
  const [s] = summarizeExpiring([row(3000, "2027-01-16T00:00:00Z"), row(5000, "2027-01-17T09:00:00Z"), row(700, "2027-02-16T00:00:00Z"), row(900, "2027-03-01T00:00:00Z")], now);
  assert.deepEqual([s.expiring, s.balance], [8700, 9600]);
  // 30일 안 몫이 1,000P 가 안 되면 아직 보내지 않는다
  assert.equal(summarizeExpiring([row(900, "2027-01-10T00:00:00Z"), row(5000, "2027-01-20T00:00:00Z")], now).length, 0);
});
