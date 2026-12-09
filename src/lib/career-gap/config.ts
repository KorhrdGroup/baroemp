/**
 * Career Gap Engine 설정값 (스펙 11/12/17/45번).
 * 코드 곳곳에 매직넘버를 흩어놓지 않고 이 파일만 조정하면 정책을 바꿀 수 있게 한다.
 */

/** 시장 통계 표본 신뢰도 경계값 (스펙 11번). <10건 LOW, 10~29건 MEDIUM, 30건+ HIGH */
export const MARKET_CONFIDENCE_THRESHOLDS = { mediumMin: 10, highMin: 30 } as const;

/** 시장 통계 분석 기본 기간 (스펙 12번) */
export const DEFAULT_MARKET_PERIOD_DAYS = 90;

/**
 * 시장 통계·경력 갭이 한 번에 읽는 공고 상한 (직종 하나 기준).
 * 통계는 조건별 "언급 비율"이라 표본이 1,000건이면 오차가 최대 ±3.1%p(95%)로, 화면의 상위 조건 순서가 거의 안 바뀐다.
 * 요양보호사(550102)처럼 3만 건이 넘는 직종을 통째로 읽고(분석 1번에 2번) 공고마다 job_requirements 를
 * 다시 쓰던 부하를 막는다. 이 수보다 적은 직종은 예전과 똑같은 공고를 읽는다.
 * 2026-12-09 운영 비교(예전 범위 → 최근 1,000건): 요양보호사 3.2만 건 → 상위 5개 조건 같음 · 비율 차이 최대 1.9%p,
 * 배송·운전 3,192건 · 단체급식 조리 1,249건 → 최대 0.6%p. 사회복지사(4,601건)는 운전 가능 8.4→19.8% 로 벌어졌는데, 오래된 공고는 본문이
 * 거의 비어 있어(평균 34자, 최근 1,000건은 284자) 예전 값이 묽어졌던 것 — 최근 표본 쪽이 공고 내용에 가깝다.
 */
export const MARKET_SAMPLE_MAX_JOBS = 1000;

/**
 * career_gap_analyses.analysis_version. 2부터 "지원 가능 공고 수"(current_eligible_job_count)를 직종 공고 전체가 아니라
 * 최근 공고 표본(최대 MARKET_SAMPLE_MAX_JOBS 건)에서 센다. 화면은 이 값을 보고 "최근 공고 최대 1,000건 중"이라고 밝힌다.
 * 1(옛 저장 결과)은 예전처럼 직종 공고 전체 기준이라 예전 문구를 쓴다.
 */
export const CAREER_GAP_SAMPLED_ANALYSIS_VERSION = 2;

/** Job Match Score가 이 값 이상이면 "지원 가능한 공고"로 집계한다 (evaluateJobFit과 동일한 B등급 경계). */
export const ELIGIBLE_JOB_MATCH_THRESHOLD = 60;

/** 이 시간 내 재계산된 Snapshot이 있으면 재사용한다 (관리자 수동 Recalculate 전까지 캐시). */
export const MARKET_SNAPSHOT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/** 결과 화면에 "참고용/데이터 부족"을 안내할 최소 표본 기준 (스펙 48번) */
export const MIN_SAMPLE_SIZE_FOR_CONFIDENT_DISPLAY = 10;

/** Counterfactual 복수조건 Simulation은 TOP N Gap까지만 계산한다 (스펙 18번 조합폭발 방지) */
export const MULTI_CONDITION_SIMULATION_TOP_N = 3;

export function computeMarketConfidence(sampleSize: number): "LOW" | "MEDIUM" | "HIGH" {
  if (sampleSize >= MARKET_CONFIDENCE_THRESHOLDS.highMin) return "HIGH";
  if (sampleSize >= MARKET_CONFIDENCE_THRESHOLDS.mediumMin) return "MEDIUM";
  return "LOW";
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
