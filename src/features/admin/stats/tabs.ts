/**
 * 통계 화면의 탭 · 하위 탭 · 카드 순서. 순서를 바꾸거나 카드를 숨길 때는 이 파일만 고친다.
 *
 * 탭을 주소(?tab=…&sub=…)에 두면 그 탭에 필요한 집계만 조회하고,
 * 새로고침하거나 링크를 넘겨도 보던 화면이 그대로 열린다.
 */

import { USAGE_SOURCE_LABELS, type UsageSource } from "@/lib/stats/labels";

export type StatsTabKey = "members" | "sales" | "channels" | "patterns" | "services" | "export";
export type ServiceSubKey = "assessment" | "jobs" | "support" | "resume";

export const STATS_TABS: readonly { key: StatsTabKey; label: string; subtitle: string; usesPeriod: boolean }[] = [
  { key: "members", label: "회원 구성", subtitle: "회사가 크고 있나 - 가입 · 진단 · 상담 흐름", usesPeriod: true },
  { key: "sales", label: "영업", subtitle: "누구에게 무엇을 팔 수 있나", usesPeriod: true },
  { key: "channels", label: "유입 경로", subtitle: "어디서 알고 들어와 가입하나 - 웹 · 앱", usesPeriod: true },
  { key: "patterns", label: "이용 패턴", subtitle: "언제 · 어떻게 쓰고 어디서 떠나나", usesPeriod: true },
  { key: "services", label: "서비스별", subtitle: "서비스 하나씩 자세히", usesPeriod: true },
  { key: "export", label: "엑셀 받기", subtitle: "목록 시트와 요약 시트를 한 파일로", usesPeriod: true },
];

export const SERVICE_SUBTABS: readonly { key: ServiceSubKey; label: string; subtitle: string; usesPeriod: boolean }[] = [
  { key: "assessment", label: "직업진단", subtitle: "진단을 끝까지 하는지, 어떤 직업이 나오는지", usesPeriod: true },
  // 공고는 며칠이면 마감돼 항상 최근 7일만 본다. 기간 선택이 안 먹으므로 감춘다.
  { key: "jobs", label: "채용공고", subtitle: "사람들이 유심히 본 공고가 무엇인지", usesPeriod: false },
  { key: "support", label: "지원금", subtitle: "진단을 끝까지 하는지, 어떤 조건의 사람이 오는지", usesPeriod: true },
  { key: "resume", label: "이력서", subtitle: "쓰다 마는지, 첨삭까지 가는지", usesPeriod: true },
];

/**
 * 탭 안 카드 순서. 줄을 옮기면 화면 순서가 바뀌고, 지우면 카드가 숨는다.
 * [a, b] 처럼 묶으면 넓은 화면에서 두 카드가 나란히 놓인다.
 */
export const MEMBERS_CARDS = ["summary", "kpis", ["funnel", "retention"], "details"] as const;
export const SALES_CARDS = ["summary", ["grades", "speed"], "opportunities", "fill"] as const;
export const CHANNEL_CARDS = ["platforms", "signups", "visits", ["installs", "stores"], "links"] as const;
export const PATTERNS_CARDS = ["summary", "heatmap", "visits", "paths", ["converters", "exits"], "details"] as const;

/** 카드 순서 목록의 카드 이름들 */
export type CardKey<T extends readonly unknown[]> = T[number] extends infer U ? (U extends readonly (infer K)[] ? K : U) : never;

/** 이용 패턴 탭의 [전체 · 웹 · 앱 전체 · 아이폰 앱 · 안드로이드 앱] 버튼 순서 */
export const USAGE_SOURCES: readonly { key: UsageSource; label: string }[] = (["all", "web", "app", "app_ios", "app_android"] as const).map((key) => ({
  key,
  label: USAGE_SOURCE_LABELS[key],
}));

export function resolveUsageSource(src?: string): UsageSource {
  return USAGE_SOURCES.find((s) => s.key === src)?.key ?? "all";
}

const SERVICE_KEYS = SERVICE_SUBTABS.map((s) => s.key) as string[];

/** 주소의 tab · sub 를 정한다. 예전 주소(?tab=assessment 등)는 서비스별 하위 탭으로 옮겨 연다. */
export function resolveStatsTab(tab?: string, sub?: string): { tab: StatsTabKey; sub: ServiceSubKey } {
  if (tab && SERVICE_KEYS.includes(tab)) return { tab: "services", sub: tab as ServiceSubKey };
  const found = STATS_TABS.find((t) => t.key === tab);
  const resolvedSub = sub && SERVICE_KEYS.includes(sub) ? (sub as ServiceSubKey) : "assessment";
  return { tab: found ? found.key : "members", sub: resolvedSub };
}

/** sub 는 서비스별 탭에서만, src 는 이용 패턴 탭에서만(전체면 생략) 주소에 붙는다. */
export function statsHref(tab: StatsTabKey, days: number, sub?: ServiceSubKey, src?: UsageSource): string {
  const subPart = tab === "services" && sub ? `&sub=${sub}` : "";
  const srcPart = tab === "patterns" && src && src !== "all" ? `&src=${src}` : "";
  return `/admin/stats?tab=${tab}${subPart}${srcPart}&period=${days}`;
}
