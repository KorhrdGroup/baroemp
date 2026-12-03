/**
 * 통계 화면과 계산이 만나는 유일한 약속.
 *
 * 서비스(src/services/stats/*)는 DB 숫자를 이 모양으로 바꿔 넘기고,
 * 화면 부품(src/features/admin/stats/ui/*)은 이 모양만 받아 그린다.
 * 디자인이 바뀌면 부품만, 계산 기준이 바뀌면 서비스만 고치면 된다.
 */

export type GoodWhen = "up" | "down";
export type ValueFormat = "count" | "hours" | "minutes" | "days" | "percent";

/** 숫자 카드 하나. previous 가 null 이면 비교하지 않는다. */
export interface KpiMetric {
  key: string;
  label: string;
  unit: string;
  current: number;
  previous: number | null;
  /** 늘어나는 게 좋은 숫자인지(가입 수), 줄어드는 게 좋은 숫자인지(대기 시간) */
  goodWhen: GoodWhen;
  format?: ValueFormat;
  /** 카드 아래 회색 한 줄 (예: "앱 출시 전") */
  note?: string;
  /** 셀 것이 없음(예: 이번 기간 처리한 상담 0건). 숫자 대신 "—" 를 보이고 비교하지 않는다. */
  missing?: boolean;
}

/** 단계마다 몇 명 남나. steps 는 앞 단계부터. */
export interface FunnelMetric {
  steps: { label: string; count: number }[];
}

/** 가입 주별 재방문. rates 는 columns 순서, null 은 "아직". */
export interface CohortMetric {
  columns: string[];
  rows: { label: string; size: number; rates: (number | null)[] }[];
}

export interface RankColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  /** 강조할 열 (영업 대상 수처럼) */
  emphasis?: boolean;
}

/** 순위 표. 행마다 hrefKey 칸에 주소가 있으면 "명단 →" 링크를 단다. */
export interface RankTableMetric {
  columns: RankColumn[];
  rows: Record<string, string | number>[];
  link?: { label: string; hrefKey: string };
}

/** 요일 × 시간 칸. cells[y][x] */
export interface HeatmapMetric {
  xLabels: string[];
  yLabels: string[];
  cells: number[][];
}

/** 두 무리 비교 (상담 신청한 사람 vs 안 한 사람) */
export interface ComparisonMetric {
  aLabel: string;
  bLabel: string;
  items: { label: string; a: number; b: number }[];
  sampleSize: number;
}

export interface FillRateMetric {
  items: { label: string; filled: number; total: number; hint?: string }[];
}

/** 한 막대에 나눠 담는 분포 (상담 가능성 A~D) */
export interface DistributionMetric {
  segments: { label: string; count: number }[];
  footnote?: string;
}

/** 카드마다 독립: 한 카드 집계가 실패해도 나머지는 보인다. */
export type MetricResult<T> = { ok: true; data: T } | { ok: false; error: string };

export function ok<T>(data: T): MetricResult<T> {
  return { ok: true, data };
}

export function fail<T>(error: string): MetricResult<T> {
  return { ok: false, error };
}
