/*
  한국 날짜(KST) 계산 — 앱 출석 체크 화면(이번 주 도장 · 이번 달 달력)과 앱 포인트 내역의 "오늘 · 어제"에 쓴다(12/8 3차).
  서버는 UTC 라 Date 의 날짜를 그대로 쓰면 아침 9시 전이 하루 앞 날짜가 된다. 날짜는 모두 "YYYY-MM-DD" 글자로 다룬다.
  주는 월요일에 시작한다(확정안 attendance.tsx 도장 칸 월 ~ 일). 바깥 모듈을 가져오지 않는 순수 계산이다.
  테스트: kst-days.test.ts (node --import tsx --test)
*/

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** 시각 → 한국 날짜 "2026-12-08" */
export function kstDateKey(at: Date | number | string): string {
  return new Date(new Date(at).getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 지금의 한국 날짜 */
export function kstTodayKey(): string {
  return kstDateKey(Date.now());
}

function parts(key: string): [number, number, number] {
  const [y, m, d] = key.split("-").map(Number);
  return [y, m, d];
}

/** 날짜 글자에 n 일을 더한다(빼려면 음수) */
export function addDaysToKey(key: string, n: number): string {
  const [y, m, d] = parts(key);
  return new Date(Date.UTC(y, m - 1, d) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 요일 번호: 월 0 · 화 1 … 일 6 */
export function weekdayMon0(key: string): number {
  const [y, m, d] = parts(key);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** 그날이 든 주의 월 ~ 일 일곱 날짜 */
export function weekKeys(key: string): string[] {
  const monday = addDaysToKey(key, -weekdayMon0(key));
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(monday, i));
}

export interface MonthInfo {
  year: number;
  month: number;
  /** 오늘 날짜(일) */
  today: number;
  lastDay: number;
  /** 1일 앞 빈 칸 수(월요일 시작 달력) */
  offset: number;
  /** 1일 날짜 글자 */
  firstKey: string;
}

export function monthInfo(key: string): MonthInfo {
  const [year, month, today] = parts(key);
  const firstKey = `${key.slice(0, 8)}01`;
  return {
    year,
    month,
    today,
    lastDay: new Date(Date.UTC(year, month, 0)).getUTCDate(),
    offset: weekdayMon0(firstKey),
    firstKey,
  };
}

/** 이번 주 · 이번 달을 모두 덮는 첫 날(주가 지난달에 걸치면 그 월요일) */
export function attendanceSinceKey(todayKey: string): string {
  const monday = weekKeys(todayKey)[0];
  const first = monthInfo(todayKey).firstKey;
  return monday < first ? monday : first;
}

/** 한국 날짜 0시를 UTC 시각 글자로(DB created_at 비교용) */
export function kstStartIso(key: string): string {
  const [y, m, d] = parts(key);
  return new Date(Date.UTC(y, m - 1, d) - KST_OFFSET_MS).toISOString();
}

/**
 * 출석 한 줄의 날짜. DB(grant_points)는 출석 줄 ref_key 에 한국 날짜를 적는다. 그 값이 날짜 꼴이 아니면(옛 줄 · 관리자 줄) 적립 시각으로 본다
 */
export function attendanceDayOf(refKey: string | null | undefined, createdAt: string): string {
  return refKey && DATE_KEY.test(refKey) ? refKey : kstDateKey(createdAt);
}

export interface AttendanceSummary {
  checkedToday: boolean;
  /** 이번 주 월 ~ 일 출석 여부 */
  week: boolean[];
  weekCount: number;
  /** 오늘이 이번 주 몇 번째 칸인지(월 0) */
  todayIndex: number;
  month: MonthInfo;
  /** 이번 달 출석한 날(일), 작은 순 */
  monthDays: number[];
  monthCount: number;
  /** 이번 달 출석으로 받은 포인트 합 */
  monthPoints: number;
}

/** 출석 줄(날짜 · 받은 포인트) → 이번 주 도장 · 이번 달 달력. 같은 날이 두 줄이어도 하루로 센다(포인트는 더한다) */
export function summarizeAttendance(rows: { day: string; amount: number }[], todayKey: string): AttendanceSummary {
  const byDay = new Map<string, number>();
  for (const r of rows) byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.amount);
  const week = weekKeys(todayKey).map((k) => byDay.has(k));
  const month = monthInfo(todayKey);
  const prefix = todayKey.slice(0, 8);
  const inMonth = [...byDay.entries()].filter(([k]) => k.startsWith(prefix) && k <= todayKey);
  return {
    checkedToday: byDay.has(todayKey),
    week,
    weekCount: week.filter(Boolean).length,
    todayIndex: weekdayMon0(todayKey),
    month,
    monthDays: inMonth.map(([k]) => Number(k.slice(8))).sort((a, b) => a - b),
    monthCount: inMonth.length,
    monthPoints: inMonth.reduce((s, [, amount]) => s + amount, 0),
  };
}

/** 내역 줄 날짜: 오늘 · 어제 · "12.3"(올해) · "2025.12.3"(지난해 이전) */
export function relativeDayLabel(iso: string, now: Date | number = Date.now()): string {
  const day = kstDateKey(iso);
  const today = kstDateKey(now);
  if (day === today) return "오늘";
  if (day === addDaysToKey(today, -1)) return "어제";
  const [y, m, d] = parts(day);
  return day.slice(0, 4) === today.slice(0, 4) ? `${m}.${d}` : `${y}.${m}.${d}`;
}
