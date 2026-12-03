import type { RateTone } from "@/lib/stats/judge";

/**
 * 통계 화면의 색은 여기서만 정한다. 디자인이 바뀌면 이 파일만 고친다.
 * 색만으로 구분하지 않도록 부품은 화살표(▲▼)나 글자를 같이 쓴다.
 */
export const TONE_TEXT: Record<RateTone, string> = {
  good: "text-emerald-600",
  warn: "text-amber-600",
  bad: "text-rose-600",
  neutral: "text-slate-400",
};

export const TONE_CHIP: Record<RateTone, string> = {
  good: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-rose-50 text-rose-700",
  neutral: "bg-slate-100 text-slate-500",
};

/** 막대 색: 기본 파랑, 강조(가장 큰 하락 · 떠나는 화면 1위)는 주황 */
export const BAR_BASE = "#3b82f6";
export const BAR_EMPHASIS = "#ea580c";
export const BAR_MUTED = "#cbd5e1";

export const TONE_BAR: Record<RateTone, string> = {
  good: "#10b981",
  warn: "#f59e0b",
  bad: "#f43f5e",
  neutral: BAR_MUTED,
};

/** 히트맵 칸 색: 0~1 비율 → 파랑 진하기 */
export function heatColor(ratio: number): string {
  if (ratio <= 0) return "#f1f5f9";
  const alpha = 0.15 + Math.min(1, ratio) * 0.85;
  return `rgba(37, 99, 235, ${alpha.toFixed(2)})`;
}
