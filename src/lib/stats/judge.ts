import type { GoodWhen, ValueFormat } from "./metrics";
import { STATS_THRESHOLDS as T } from "./thresholds";

/**
 * 숫자를 보고 "좋아졌나 · 나빠졌나 · 판단 이른가"를 정하는 곳은 여기 하나뿐이다.
 * 화면 부품은 이 결과만 받아 색을 칠한다.
 */

export type Tone = "good" | "bad" | "neutral";
export type RateTone = Tone | "warn";

export interface Comparison {
  diff: number;
  /** 비교 기간 대비 %(부호 포함). 비교 기간이 0이면 null */
  pct: number | null;
  direction: "up" | "down" | "same";
  /** 비교 기간 0 → 이번에 처음 생김 */
  isNew: boolean;
}

export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function compare(current: number, previous: number | null): Comparison | null {
  if (previous === null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "same";
  if (previous === 0) return { diff, pct: null, direction, isNew: direction === "up" };
  const pct = Math.round((Math.abs(diff) / Math.abs(previous)) * 100) * Math.sign(diff);
  return { diff, pct: pct === 0 ? 0 : pct, direction, isNew: false };
}

export function trendTone(c: Comparison | null, goodWhen: GoodWhen): Tone {
  if (!c || c.direction === "same") return "neutral";
  return c.direction === goodWhen ? "good" : "bad";
}

export function isSmallSample(n: number): boolean {
  return n < T.smallSample;
}

/** 다시 찾아온 비율 색 */
export function rateTone(pct: number): RateTone {
  return pct >= T.retentionGood ? "good" : pct >= T.retentionWarn ? "warn" : "bad";
}

/** 영업 정보 채움률 색 */
export function fillTone(pct: number): RateTone {
  return pct >= T.fillGood ? "good" : pct >= T.fillWarn ? "warn" : "bad";
}

export function formatValue(value: number, format: ValueFormat = "count"): string {
  switch (format) {
    case "hours":
      // 0.999시간이 "60분"으로 나오지 않게 반올림한 뒤 단위를 고른다.
      if (Math.round(value * 60) < 60) return `${Math.round(value * 60)}분`;
      if (value < 48) return `${Math.round(value)}시간`;
      return `${Math.round((value / 24) * 10) / 10}일`;
    case "minutes":
      if (Math.round(value * 60) < 60) return `${Math.round(value * 60)}초`;
      return `${Math.round(value)}분`;
    case "days":
      if (Math.round(value * 24) < 24) return value * 24 < 1 ? "1시간 미만" : `${Math.round(value * 24)}시간`;
      return `${Math.round(value * 10) / 10}일`;
    case "percent":
      return `${Math.round(value)}%`;
    default:
      return Math.round(value).toLocaleString("ko-KR");
  }
}

/** 화면 단위로 반올림하면 0 이 되는 차이인지(예: 화면 0.3개 · 0.3%p · 20초 미만의 분 차이) */
export function isNegligible(size: number, format: ValueFormat = "count"): boolean {
  const v = Math.abs(size);
  switch (format) {
    case "hours":
    case "minutes":
      return Math.round(v * 60) === 0; // 시간은 분, 분은 초 단위까지 본다
    case "days":
      return Math.round(v * 24) === 0;
    default:
      return Math.round(v) === 0;
  }
}

/** "▲ 3명 (60%)" · "▼ 4시간 (44%)" · "▲ 3명 (새로 생김)" · "지난 기간과 같음" · "지난 기간과 비슷함" */
export function formatDelta(c: Comparison | null, unit: string, format?: ValueFormat): string {
  if (!c) return "";
  if (c.direction === "same") return "지난 기간과 같음";
  if (isNegligible(c.diff, format)) return "지난 기간과 비슷함";
  const arrow = c.direction === "up" ? "▲" : "▼";
  const size = Math.abs(c.diff);
  // 비율끼리의 차이는 %p 로 쓴다(19% → 38% 는 "19%p 늘었다").
  const amount =
    format === "percent" ? `${formatValue(size, format)}p` : format && format !== "count" ? formatValue(size, format) : `${formatValue(size)}${unit}`;
  const tail = c.isNew ? "새로 생김" : `${Math.abs(c.pct ?? 0)}%`;
  return `${arrow} ${amount} (${tail})`;
}
