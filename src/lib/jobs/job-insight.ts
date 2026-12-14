/*
  앱 공고 상세 "이 일자리 합격 준비" 카드(12/11 시안)의 순수 규칙.
  원칙: 숫자는 실제 공고에서 센 값만 쓴다. "취업률"처럼 우리가 모르는 값은 만들지 않는다
  (회원이 스스로 누르는 "취업 성공" 기록이 충분히 쌓이기 전까지).
*/
import type { RequirementLevel } from "@/types";
import type { RelatedCert } from "./related-certs";

/** 공고 · 직종 통계에 "자격 · 면허"로 보여 줄 요구조건 종류. 경험 · 성향은 자격이 아니라 뺀다. */
export const INSIGHT_REQUIREMENT_CATEGORIES = new Set(["QUALIFICATION", "DRIVING", "COMPUTER"]);

/** 직종 통계를 사실처럼 보여 줄 최소 공고 수. 표본이 작으면 2건 중 2건 = 100% 같은 숫자가 나와 오해를 산다. */
export const INSIGHT_MIN_SAMPLE = 30;

/** 직종 통계 칸에 보일 자격: 공고 절반 이상(50%)이 필수 · 우대로 적은 것만, 많아야 2개(12/11 피드백 — 낮은 비율은 "꼭 필요"로 오해된다) */
export const INSIGHT_ROW_MIN_RATE = 50;
export const INSIGHT_ROW_LIMIT = 2;

/** 보일 줄만 남긴다(높은 비율 순으로 이미 정렬된 줄) */
export function visibleMarketRows(rows: InsightMarketRow[]): InsightMarketRow[] {
  return rows.filter((row) => row.rate >= INSIGHT_ROW_MIN_RATE).slice(0, INSIGHT_ROW_LIMIT);
}

export interface InsightQualification {
  name: string;
  level: "필수" | "우대";
  /** 로그인 회원의 보유 여부. 손님은 null. 회원인데 null 이면 "내 자격에 없어요"(등록된 자격 기준). */
  held: boolean | null;
}

export interface InsightMarketRow {
  name: string;
  /** 같은 직종 공고 중 필수 또는 우대로 적은 비율(0~100, 정수). */
  rate: number;
  /** 필수로 적은 비율(0~100, 정수). */
  requiredRate: number;
}

export interface InsightMarket {
  categoryName: string;
  periodDays: number;
  sampleSize: number;
  rows: InsightMarketRow[];
  /** 개발 서버(예시 공고)에서 보여 주는 예시 숫자인지. 화면에 꼭 밝힌다. */
  isExample: boolean;
}

export interface InsightLink {
  label: string;
  sub: string;
  href: string;
}

export interface JobInsight {
  /** 공고 직종 코드(연결 단추 앞 직종 그림) */
  category: string | null;
  qualifications: InsightQualification[];
  market: InsightMarket | null;
  link: InsightLink;
  /** 이 일과 관련된 한평생직업훈련 과정(없으면 빈 목록 — 칸을 숨긴다) */
  certs: RelatedCert[];
}

export function levelLabel(level: RequirementLevel): "필수" | "우대" | null {
  if (level === "REQUIRED") return "필수";
  if (level === "PREFERRED") return "우대";
  return null;
}

/**
 * 같은 직종 공고들에서 뽑은 요구조건을 세어, 필수 · 우대로 많이 적힌 자격 순으로 돌려준다.
 * extractedPerJob: 공고마다 [요구조건 id, 수준] 목록. names: id → 이름.
 */
export function tallyCategoryQualifications(
  extractedPerJob: { requirementId: string; level: RequirementLevel }[][],
  names: Map<string, string>,
  options: { minRate?: number; limit?: number } = {},
): InsightMarketRow[] {
  const sample = extractedPerJob.length;
  if (sample === 0) return [];
  const counts = new Map<string, { any: number; required: number }>();
  for (const list of extractedPerJob) {
    const seen = new Set<string>();
    for (const { requirementId, level } of list) {
      if (!names.has(requirementId) || level === "MENTIONED" || seen.has(requirementId)) continue;
      seen.add(requirementId);
      const c = counts.get(requirementId) ?? { any: 0, required: 0 };
      c.any += 1;
      if (level === "REQUIRED") c.required += 1;
      counts.set(requirementId, c);
    }
  }
  const minRate = options.minRate ?? INSIGHT_ROW_MIN_RATE;
  return [...counts.entries()]
    .map(([id, c]) => ({ name: names.get(id)!, rate: Math.round((c.any / sample) * 100), requiredRate: Math.round((c.required / sample) * 100) }))
    .filter((r) => r.rate >= minRate)
    .sort((a, b) => b.rate - a.rate || b.requiredRate - a.requiredRate)
    .slice(0, options.limit ?? INSIGHT_ROW_LIMIT);
}

/**
 * 카드 아래 연결 단추. 사회복지 · 돌봄 계열은 우리 상담(과정 알아보기)으로 문의를 받는다(12/11 요청).
 * 나머지는 직종에 맞는 다음 걸음으로(지원금 찾기 · 비슷한 공고 · 직업진단).
 * mainQualification: 이 공고(없으면 직종)에서 가장 중요한 자격 이름 — 상담 신청 칸을 미리 채운다.
 */
export function insightLink(jobCategory: string | undefined, mainQualification: string | undefined): InsightLink {
  const consult = (name: string): InsightLink => ({
    label: `${name} 과정 상담`,
    sub: "기간 · 비용을 알려 드려요",
    href: `/consulting?about=${encodeURIComponent(name)}`,
  });
  switch (jobCategory) {
    case "social_worker":
      return consult(mainQualification ?? "사회복지사 2급");
    case "care_worker":
      return consult(mainQualification ?? "요양보호사");
    case "logistics_driver":
      return { label: "면허 비용 지원 찾기", sub: "내게 맞는 지원금을 찾아요", href: "/benefits?start=1" };
    case "office_admin":
      return { label: "컴퓨터 자격 비용 지원", sub: "내게 맞는 지원금을 찾아요", href: "/benefits?start=1" };
    case "facility_cleaning":
      return { label: "비슷한 공고 더 보기", sub: "시설 · 청소 일자리 모아 보기", href: "/jobs?category=facility_cleaning" };
    case "hospital_companion":
      return { label: "직업진단 받아 보기", sub: "3~5분이면 끝나요", href: "/assessment" };
    default:
      return { label: "직업진단 받아 보기", sub: "3~5분이면 끝나요", href: "/assessment" };
  }
}

/**
 * 개발 서버(예시 공고 8건뿐)에서 카드 모양을 보려고 쓰는 예시 숫자. 실서버에서는 쓰지 않는다
 * (isExample 이면 화면에 "예시 숫자"라고 밝힌다). 이름은 실제 자격 이름.
 */
export const EXAMPLE_MARKET: Record<string, { sampleSize: number; rows: InsightMarketRow[] }> = {
  logistics_driver: { sampleSize: 248, rows: [{ name: "1종 보통 운전면허", rate: 72, requiredRate: 61 }, { name: "지게차운전기능사", rate: 18, requiredRate: 4 }, { name: "화물운송종사자격", rate: 12, requiredRate: 9 }] },
  social_worker: { sampleSize: 412, rows: [{ name: "사회복지사 2급", rate: 94, requiredRate: 88 }, { name: "요양보호사 자격", rate: 21, requiredRate: 3 }, { name: "1종 보통 운전면허", rate: 17, requiredRate: 2 }] },
  care_worker: { sampleSize: 1000, rows: [{ name: "요양보호사 자격", rate: 97, requiredRate: 95 }, { name: "1종 보통 운전면허", rate: 14, requiredRate: 3 }] },
  office_admin: { sampleSize: 356, rows: [{ name: "컴퓨터활용능력", rate: 23, requiredRate: 4 }, { name: "워드프로세서", rate: 11, requiredRate: 1 }] },
  facility_cleaning: { sampleSize: 287, rows: [{ name: "경비원 신임교육 이수", rate: 31, requiredRate: 19 }, { name: "전기기능사", rate: 13, requiredRate: 2 }] },
  hospital_companion: { sampleSize: 64, rows: [{ name: "요양보호사 자격", rate: 41, requiredRate: 6 }, { name: "1종 보통 운전면허", rate: 28, requiredRate: 9 }] },
};
