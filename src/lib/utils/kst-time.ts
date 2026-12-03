/**
 * DB 시각(UTC, 예: "2026-12-03T01:39:50+00:00")을 한국 시각 글자로 바꾼다.
 * 앞 글자만 자르면(iso.slice(0, 16)) UTC 그대로라 9시간 이르게 보이고, 오전 9시 전 일은 날짜까지 전날로 보인다.
 * 서버(Vercel, UTC)와 브라우저 어디서 불러도 같은 결과가 나오게 시간대를 직접 더한다(한국은 서머타임 없음).
 * 날짜만 있는 값("2026-12-21")은 그 날짜 그대로 나온다. 읽을 수 없는 값은 받은 글자를 그대로 돌려준다.
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

function toKstIso(value: string): string | null {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + KST_OFFSET_MS).toISOString();
}

/** "2026-12-03" */
export function kstDate(value: string): string {
  const iso = toKstIso(value);
  return iso ? iso.slice(0, 10) : value;
}

/** "2026-12-03 10:39" */
export function kstDateTime(value: string): string {
  const iso = toKstIso(value);
  return iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : value;
}

/** 지금 한국 날짜 "2026-12-03" */
export function kstToday(): string {
  return kstDate(new Date().toISOString());
}

/** 오늘(한국 날짜)에서 n일 전 한국 자정. 하루 단위 집계의 시작 시각으로 쓴다. */
export function kstMidnightDaysAgo(n: number): Date {
  return new Date(`${kstDate(new Date(Date.now() - n * DAY_MS).toISOString())}T00:00:00+09:00`);
}
