import type { FunnelMetric } from "./metrics";

/** 앞 단계 대비 가장 많이 빠진 단계의 번호(1부터). 빠진 곳이 없으면 -1. */
export function worstDropIndex(steps: FunnelMetric["steps"]): number {
  let worst = -1;
  let worstRate = 0;
  for (let i = 1; i < steps.length; i += 1) {
    const prev = steps[i - 1].count;
    if (prev <= 0) continue;
    const dropRate = (prev - steps[i].count) / prev;
    if (dropRate > worstRate) {
      worstRate = dropRate;
      worst = i;
    }
  }
  return worst;
}
