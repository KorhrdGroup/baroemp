/*
  앱 지원금 화면(확정안 support.tsx, 12/9 8차)에서 쓰는 순수 함수. 화면 코드(features/app-ui/app-support*.tsx)와 나눠 시험한다.
  웹 지원금 화면(features/support/*)은 이 파일을 쓰지 않는다.
*/
import type { MatchReasonDetail, SupportEligibilityGrade, SupportProgram } from "@/types";

/** 금액 글에서 파랗게 칠할 핵심(홈 지원금 카드 · 웹 support-bento 와 같은 규칙). 없으면 key 가 undefined */
const KEY_PART = /(\d[\d,]*만\s?원|전액|무료)/;
export function splitAmountKey(amount: string): { before: string; key?: string; after: string } {
  const m = KEY_PART.exec(amount);
  if (!m) return { before: amount, after: "" };
  return { before: amount.slice(0, m.index), key: m[0], after: amount.slice(m.index + m[0].length) };
}

/**
 * 카드 아랫줄 신청기간. 끝나는 날을 알면 "12.31 마감"(올해가 아니면 연도까지), 모르면 원문(없으면 "상시").
 * 끝나는 날: applicationEndAt(동기화가 채운 날짜) → 원문 "~ 2026.12.31" · "~2026. 12. 10" 꼴 순.
 */
export function supportPeriodLabel(period: string | undefined, endAt: string | undefined, now: Date): string {
  const thisYear = Number(now.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 4));
  const fmt = (y: number, m: number, d: number) =>
    `${y === thisYear ? "" : `${y}.`}${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")} 마감`;
  if (endAt) {
    const kst = new Date(endAt);
    if (!Number.isNaN(kst.getTime())) {
      const [y, m, d] = kst.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).split("-").map(Number);
      return fmt(y, m, d);
    }
  }
  const text = period?.trim();
  if (!text) return "상시";
  const end = /~\s*(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/.exec(text);
  if (end) return fmt(Number(end[1]), Number(end[2]), Number(end[3]));
  return text;
}

/** 지역: 전국이면 "전국", 기관 이름이 이미 그 지역이면(같은 말 두 번) 빼고, 모르면 뺀다(웹 카드와 같은 규칙). */
export function supportRegionText(
  regionScope: string | undefined,
  regionLabel: string | undefined,
  orgRegion: string | undefined,
): string | undefined {
  if (!regionScope) return undefined;
  if (regionScope === "national") return "전국";
  if (orgRegion === regionScope) return undefined;
  return regionLabel ?? regionScope;
}

/*
  카드 "○○ 조건이 맞아요"에 쓸 짧은 조건 이름(웹 결과 카드도 이 표를 쓴다). 여기 없는 근거는 카드에 보이지 않는다.
  한정 대상(한부모 · 장애 · 기초수급 · 유공자)은 여기 넣지 않는다 — 회원 답으로만 맞춘 것이라 "맞아요"로 단정하지 않고
  matchedReasonLine 이 "답하신 대상에 해당할 수 있어요"로 따로 적는다(12-10).
*/
const REASON_NAME: Record<string, string> = {
  region_match: "지역",
  employment_status: "취업 상태",
  qualification: "자격",
  job_category: "경력",
  training_willingness: "교육 의향",
  age_range: "나이",
  age_group: "나이",
  region_national: "전국 대상",
};
const REASON_ORDER = Object.keys(REASON_NAME);

/** 맞은 근거 → 조건 이름(겹치는 이름은 한 번만, 사람을 더 가르는 조건부터). */
export function matchedReasonNames(reasons: MatchReasonDetail[] = []): string[] {
  const names = reasons
    .filter((r) => REASON_NAME[r.ruleKey])
    .sort((a, b) => REASON_ORDER.indexOf(a.ruleKey) - REASON_ORDER.indexOf(b.ruleKey))
    .map((r) => REASON_NAME[r.ruleKey]);
  return names.filter((n, i) => names.indexOf(n) === i);
}

/** 한정 대상 제도에 회원이 해당한다고 답해 더한 근거(support-eligibility 의 special_target). */
const SPECIAL_TARGET_RULE = "special_target";

export interface MatchedReasonLine {
  /** 굵게 보일 조건 이름(없을 수 있다) */
  names: string[];
  /** 이름 뒤에 붙는 말. 이름이 없으면 이 말만 적는다. 둘 다 비면 줄을 그리지 않는다. */
  tail: string;
}

/**
 * 카드의 맞은 조건 한 줄(웹 결과 카드 · 앱 카드 같은 말).
 *   지역 · 나이 조건이 맞아요
 *   지역 · 나이 조건이 맞고, 답하신 대상에 해당할 수 있어요
 *   답하신 대상에 해당할 수 있어요
 * 한정 대상은 진단 답("본인 또는 가족" 질문)으로만 맞춘 것이라 단정하지 않는다(12-10).
 */
export function matchedReasonLine(reasons: MatchReasonDetail[] = []): MatchedReasonLine {
  const names = matchedReasonNames(reasons);
  const maybeTarget = reasons.some((r) => r.ruleKey === SPECIAL_TARGET_RULE && r.score > 0);
  if (names.length > 0) return { names, tail: maybeTarget ? " 조건이 맞고, 답하신 대상에 해당할 수 있어요" : " 조건이 맞아요" };
  return { names, tail: maybeTarget ? "답하신 대상에 해당할 수 있어요" : "" };
}

export type GradeCounts = Record<SupportEligibilityGrade, number>;

/** 앱 결과에 보이는 세 등급(확정안 GRADES). LOW(가능성 낮음)는 앱 결과에 카드도 칸도 없다 */
export const APP_SUPPORT_GRADES = ["HIGH", "MEDIUM", "CHECK_REQUIRED"] as const satisfies readonly SupportEligibilityGrade[];

/** 세 칸 합(= 앱 결과에 보이는 카드 수) */
export function visibleSupportCount(counts: GradeCounts): number {
  return APP_SUPPORT_GRADES.reduce((sum, g) => sum + (counts[g] ?? 0), 0);
}

/**
 * 결과 머리 두 줄(확정안: "김영희님이 받을 가능성 높은 / 지원제도 2개를 찾았어요").
 * 높은 가능성이 없으면 웹 결과 화면처럼 "가능성 있는" → "조건 확인이 필요한" 순으로 센다. 숫자는 늘 아래 세 칸 가운데 하나와 같다
 * (마지막 갈래도 전체 매칭 수가 아니라 "확인 필요" 칸 — 앞 두 칸이 0 이라 세 칸 합과 같다, 12/9).
 */
export function supportResultHeadline(name: string | undefined, counts: GradeCounts): { lead: string; count: number } {
  const who = name ? `${name}님이 ` : "";
  if (counts.HIGH > 0) return { lead: `${who}받을 가능성 높은`, count: counts.HIGH };
  if (counts.MEDIUM > 0) return { lead: `${who}받을 가능성 있는`, count: counts.MEDIUM };
  return { lead: `${who}조건 확인이 필요한`, count: visibleSupportCount(counts) };
}

/** 분야 묶음은 많은 차례(같으면 원래 차례: 안정 정렬). 확정안 SupportResult 가 거른 뒤 다시 세우는 것과 같다 */
const byCountDesc = <G extends { items: unknown[] }>(groups: G[]): G[] => [...groups].sort((a, b) => b.items.length - a.items.length);

/** 앱 결과 묶음에서 LOW 카드를 빼고(확정안 세 칸에 없는 등급), 빈 묶음을 빼고, 묶음을 다시 많은 차례로 */
export function dropLowGrade<T extends { grade: SupportEligibilityGrade }, G extends { items: T[] }>(groups: G[]): G[] {
  return byCountDesc(groups.map((g): G => ({ ...g, items: g.items.filter((i) => i.grade !== "LOW") })).filter((g) => g.items.length > 0));
}

/** 등급 거르기: "all" 이면 그대로, 아니면 그 등급만. 빈 묶음은 빼고, 거른 뒤 묶음을 많은 차례로 다시 세운다(확정안 12/9). */
export function filterGroupsByGrade<T extends { grade: SupportEligibilityGrade }, G extends { items: T[] }>(
  groups: G[],
  grade: SupportEligibilityGrade | "all",
): G[] {
  return byCountDesc(
    groups
      .map((g): G => ({ ...g, items: grade === "all" ? g.items : g.items.filter((i) => i.grade === grade) }))
      .filter((g) => g.items.length > 0),
  );
}

/**
 * 공공데이터 원문의 구분 기호를 읽기 좋게(웹 상세와 같은 규칙).
 * "방문신청||직접입력" → "방문신청 · 직접입력", "청년정책팀/041-950-4542" → "청년정책팀 · 041-950-4542".
 */
export function tidySourceText(value: string): string {
  return value.replace(/\s*\|\|\s*/g, " · ").replace(/\s*\/\s*(?=\d{2,4}-\d{3,4}-\d{4})/g, " · ");
}

/** 지원내용 칸: 원문이 사업 상세와 같은 글이면(두 번 나옴) 금액 글로 대신한다(웹 상세와 같은 규칙). */
export function supportBenefitText(benefit: string | undefined, description: string | undefined, amount: string | undefined): string | undefined {
  const b = benefit?.trim();
  if (!b) return amount;
  if (description && b === description.trim()) return amount;
  return b;
}

/** 지원대상 칸: 서술이 없으면 나이 · 취업 상태 조건으로 만든다(웹 상세와 같은 규칙). */
export function supportTargetText(
  target: string | undefined,
  ageMin: number | undefined,
  ageMax: number | undefined,
  statusLabels: string[],
): string | undefined {
  if (target) return target;
  const parts: string[] = [];
  if (ageMin || ageMax) parts.push(`만 ${ageMin ?? 0}세${ageMax ? `~${ageMax}세` : " 이상"}`);
  if (statusLabels.length) parts.push(statusLabels.join("/"));
  return parts.length ? parts.join(" · ") : undefined;
}

/** "12.09" 꼴 오늘 날짜(한국 시간). 홈 · 웹 지원금 소개의 "○○ 기준"과 같다. */
export function kstMonthDay(now: Date): string {
  return now
    .toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" })
    .replace(/\.\s?/g, ".")
    .replace(/\.$/, "");
}

/**
 * 앱 지원금 상세(서버 page → 클라이언트 AppSupportDetail)에 넘기는 칸. 화면에 그리는 칸만 — 넘긴 값은 모두 휴대폰으로 가고
 * 손님에게도 열리므로 원본 응답(rawPayload) · 내부 점수 등은 싣지 않는다(12/9 리뷰).
 * "use client" 파일에 두면 서버에서 배열이 아니라 클라이언트 참조로 읽혀 .map 이 터진다(12/9 시뮬레이터) — 그래서 여기 둔다.
 */
export const APP_SUPPORT_DETAIL_FIELDS = ["id", "title", "audience", "category", "description", "benefitDescription", "supportAmountText", "targetDescription", "targetAgeMin", "targetAgeMax", "employmentStatusTargets", "applicationPeriod", "applicationMethod", "contact", "requiredDocuments", "departmentName", "sourceUrl", "applyUrl", "externalSource", "externalId"] as const;
export type AppSupportDetailProgram = Pick<SupportProgram, (typeof APP_SUPPORT_DETAIL_FIELDS)[number]>;

/** 지원금 정보의 원본 출처(구글 플레이 "정부 정보" 정책: 출처로 가는 링크가 화면과 앱 설명에 있어야 한다, 12-17 반려) */
export const GOV24_BENEFITS_URL = "https://www.gov.kr/portal/rcvfvrSvc/main";

/** 이 제도의 정부24 공식 화면. 정부24 에서 온 제도가 아니면 혜택 첫 화면 */
export function gov24ProgramUrl(externalSource: string | null | undefined, externalId: string | null | undefined): string {
  return externalSource === "public_service" && externalId
    ? `https://www.gov.kr/portal/rcvfvrSvc/dtlEx/${encodeURIComponent(externalId)}`
    : GOV24_BENEFITS_URL;
}
