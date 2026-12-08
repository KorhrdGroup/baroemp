import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToKey,
  attendanceDayOf,
  attendanceSinceKey,
  kstDateKey,
  kstStartIso,
  monthInfo,
  relativeDayLabel,
  summarizeAttendance,
  weekKeys,
  weekdayMon0,
} from "./kst-days";

test("한국 날짜: UTC 15시 전후로 날이 바뀐다", () => {
  assert.equal(kstDateKey("2026-12-07T14:59:59Z"), "2026-12-07");
  assert.equal(kstDateKey("2026-12-07T15:00:00Z"), "2026-12-08");
  assert.equal(kstDateKey(new Date("2026-12-31T16:00:00Z")), "2027-01-01");
});

test("날짜 더하기 · 요일 · 주(월요일 시작)", () => {
  assert.equal(addDaysToKey("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToKey("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysToKey("2028-03-01", -1), "2028-02-29");
  // 2026-12-08 은 화요일
  assert.equal(weekdayMon0("2026-12-08"), 1);
  assert.equal(weekdayMon0("2026-12-13"), 6);
  assert.deepEqual(weekKeys("2026-12-08"), [
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-12",
    "2026-12-13",
  ]);
  // 일요일은 그 주의 마지막 칸
  assert.equal(weekKeys("2026-12-13")[0], "2026-12-07");
});

test("달 정보: 마지막 날 · 1일 앞 빈 칸", () => {
  // 2026-12-01 은 화요일 → 월요일 칸 하나가 빈다
  assert.deepEqual(monthInfo("2026-12-08"), { year: 2026, month: 12, today: 8, lastDay: 31, offset: 1, firstKey: "2026-12-01" });
  assert.equal(monthInfo("2026-02-10").lastDay, 28);
  assert.equal(monthInfo("2028-02-10").lastDay, 29);
  // 2026-11-01 은 일요일 → 빈 칸 여섯
  assert.equal(monthInfo("2026-11-15").offset, 6);
});

test("읽기 시작 날: 주가 지난달에 걸치면 그 월요일", () => {
  assert.equal(attendanceSinceKey("2026-12-02"), "2026-11-30");
  assert.equal(attendanceSinceKey("2026-12-20"), "2026-12-01");
  assert.equal(kstStartIso("2026-12-01"), "2026-11-30T15:00:00.000Z");
});

test("출석 줄 날짜: ref_key 가 날짜면 그 값, 아니면 적립 시각의 한국 날짜", () => {
  assert.equal(attendanceDayOf("2026-12-08", "2026-12-07T15:30:00Z"), "2026-12-08");
  assert.equal(attendanceDayOf("", "2026-12-07T15:30:00Z"), "2026-12-08");
  assert.equal(attendanceDayOf(null, "2026-12-07T10:00:00Z"), "2026-12-07");
});

test("출석 요약: 이번 주 도장 · 이번 달 날 수 · 포인트", () => {
  const rows = [
    { day: "2026-11-30", amount: 1000 }, // 지난달이지만 이번 주(월)
    { day: "2026-12-01", amount: 1000 },
    { day: "2026-12-01", amount: 0 }, // 같은 날 두 줄은 하루
    { day: "2026-12-02", amount: 200 },
    { day: "2026-11-20", amount: 200 }, // 이번 주도 이번 달도 아님
  ];
  const s = summarizeAttendance(rows, "2026-12-02");
  assert.equal(s.checkedToday, true);
  assert.deepEqual(s.week, [true, true, true, false, false, false, false]);
  assert.equal(s.weekCount, 3);
  assert.equal(s.todayIndex, 2);
  assert.deepEqual(s.monthDays, [1, 2]);
  assert.equal(s.monthCount, 2);
  assert.equal(s.monthPoints, 1200);

  const empty = summarizeAttendance([], "2026-12-08");
  assert.equal(empty.checkedToday, false);
  assert.equal(empty.weekCount, 0);
  assert.equal(empty.monthCount, 0);
  assert.equal(empty.monthPoints, 0);
});

test("내역 날짜: 오늘 · 어제 · 올해 · 지난해", () => {
  const now = new Date("2026-12-08T03:00:00Z"); // 한국 12/8 낮
  assert.equal(relativeDayLabel("2026-12-08T00:10:00Z", now), "오늘");
  assert.equal(relativeDayLabel("2026-12-07T14:59:00Z", now), "어제");
  assert.equal(relativeDayLabel("2026-12-03T01:00:00Z", now), "12.3");
  assert.equal(relativeDayLabel("2025-12-03T01:00:00Z", now), "2025.12.3");
});
