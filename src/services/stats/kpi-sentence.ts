import type { KpiMetric } from "@/lib/stats/metrics";
import { compare, formatValue, isNegligible, trendTone } from "@/lib/stats/judge";
import type { SummaryCandidate } from "@/lib/stats/sentences";

/**
 * 숫자 카드 하나 → 요약 후보 문장. 변화가 없으면 문장을 만들지 않는다.
 * 예: "새로 가입 8명, 지난 30일보다 3명 늘었어요."
 */
export function kpiSentence(item: KpiMetric, prevLabel: string): SummaryCandidate | null {
  const c = compare(item.current, item.previous);
  if (!c || c.direction === "same" || isNegligible(c.diff, item.format)) return null;
  const tone = trendTone(c, item.goodWhen);
  const isCount = !item.format || item.format === "count";
  const now = isCount ? `${formatValue(item.current)}${item.unit}` : formatValue(item.current, item.format);
  const diff = isCount
    ? `${formatValue(Math.abs(c.diff))}${item.unit}`
    : `${formatValue(Math.abs(c.diff), item.format)}${item.format === "percent" ? "p" : ""}`;
  const isDuration = item.format === "hours" || item.format === "minutes" || item.format === "days";
  const verb = c.direction === "up" ? (isDuration ? "길어졌어요" : "늘었어요") : isDuration ? "짧아졌어요" : "줄었어요";
  return {
    text: `${item.label} ${now}, ${prevLabel}보다 ${diff} ${verb}.`,
    severity: tone === "bad" ? "bad" : tone === "good" ? "good" : "neutral",
    magnitude: c.isNew ? 100 : Math.abs(c.pct ?? 0),
    // 사람 · 건 수 카드만 그 숫자가 곧 표본 크기다. 시간 · 비율 카드는 부르는 쪽이 바탕 인원을 넣는다.
    sampleSize: isCount ? Math.max(item.current, item.previous ?? 0) : undefined,
    icon: c.direction === "up" ? "up" : "down",
  };
}
