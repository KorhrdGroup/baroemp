import type { HeatmapMetric } from "@/lib/stats/metrics";
import { WEEKDAY_LABELS } from "@/lib/stats/labels";

/**
 * 요일 × 시간 표 만들기 (통계 > 이용 패턴). DB 를 읽지 않는 순수 함수.
 * dow 는 ISO 요일(1=월 ~ 7=일), hour 는 한국 시각 0~23.
 */

export interface HeatCell {
  dow: number;
  hour: number;
  people: number;
}

const DEFAULT_HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6~23시. 새벽은 거의 없어 칸만 차지한다.
const TOP_N = 3;

/** 보여 줄 시간: 기본 6~23시 + 실제 기록이 있는 새벽 시간 */
export function heatmapHours(rows: HeatCell[]): number[] {
  const hours = new Set(DEFAULT_HOURS);
  for (const r of rows) if (r.people > 0 && Number.isInteger(r.hour) && r.hour >= 0 && r.hour <= 23) hours.add(r.hour);
  return [...hours].sort((a, b) => a - b);
}

export function toHeatmap(rows: HeatCell[], hours: number[] = heatmapHours(rows)): HeatmapMetric & { top: HeatCell[] } {
  const cells = WEEKDAY_LABELS.map(() => hours.map(() => 0));
  for (const r of rows) {
    const x = hours.indexOf(r.hour);
    if (r.dow < 1 || r.dow > 7 || x < 0) continue;
    cells[r.dow - 1][x] = r.people;
  }
  const top = rows
    .filter((r) => r.people > 0 && r.dow >= 1 && r.dow <= 7 && hours.includes(r.hour))
    .sort((a, b) => b.people - a.people || a.hour - b.hour || a.dow - b.dow)
    .slice(0, TOP_N);
  return { xLabels: hours.map(String), yLabels: WEEKDAY_LABELS, cells, top };
}
