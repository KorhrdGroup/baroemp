import { isSmallSample } from "./judge";

/**
 * 탭 맨 위 "요약 3줄".
 * AI 가 아니라 정해진 규칙으로 고른다(같은 숫자면 같은 문장, 비용 없음).
 * 각 탭의 서비스가 후보 문장을 만들고, 여기서 중요한 3개를 고른다.
 */

export type Severity = "bad" | "opportunity" | "good" | "neutral";
export type SummaryIcon = "up" | "down" | "alert" | "target" | "clock" | "search" | "exit";

export interface SummaryCandidate {
  text: string;
  severity: Severity;
  /** 같은 등급 안에서 순서를 정하는 크기 (변화 %, 사람 수 등) */
  magnitude: number;
  /** 이 문장의 바탕이 되는 사람 수. 적으면 뒤로 뺀다. */
  sampleSize?: number;
  icon?: SummaryIcon;
}

const RANK: Record<Severity, number> = { bad: 0, opportunity: 1, good: 2, neutral: 3 };

/** 나쁜 소식 → 영업 기회 → 좋은 소식 순, 같은 등급이면 변화가 큰 것부터. */
export function pickSummary(candidates: SummaryCandidate[], n = 3): SummaryCandidate[] {
  // 크기가 NaN · 무한대면 0으로 본다(정렬 비교가 깨져 다른 문장 순서까지 섞이지 않게).
  const size = (c: SummaryCandidate) => (Number.isFinite(c.magnitude) ? c.magnitude : 0);
  const sorted = [...candidates].sort((a, b) => RANK[a.severity] - RANK[b.severity] || size(b) - size(a));
  const isSolid = (c: SummaryCandidate) => c.sampleSize === undefined || !isSmallSample(c.sampleSize);
  // 사람이 적은 문장은 빼지 않고 뒤로 보낸다. 서비스 초기에는 거의 다 적어서, 빼면 요약이 비어 버린다.
  return [...sorted.filter(isSolid), ...sorted.filter((c) => !isSolid(c))].slice(0, n);
}
