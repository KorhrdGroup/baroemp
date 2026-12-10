import type { CareerProfile, SupportProgram } from "@/types";
import { quotePostgrestValue } from "@/lib/data/postgrest-paging";
import { CAREER_RELEVANCE_THRESHOLD } from "./career-relevance";
import { normalizeInterestTags } from "@/lib/matching/interest-tags";

/**
 * 관리자 회원 상세의 "맞는 지원금" 후보 고르기.
 *
 * 예전에는 support_programs 전체(1만여 건)를 findAll 로 읽었는데 PostgREST 가 1000건에서 잘라
 * 그 1000건 안에서만 골랐고, 마감된 지원금도 섞였다(12-09 점검).
 * 이제 DB 에서 "지금 신청할 수 있고 + 매칭 엔진이 점수를 줄 수 있는" 것만 가져온다.
 * 12-09 3차: 웹 · 앱 사용자 화면과 같은 관련도 기준(CAREER_RELEVANCE_THRESHOLD)도 건다 — 보강으로 지역 · 나이 칸이
 * 채워지자 체육시설 감면 · 장수축하물품처럼 취업과 무관한 혜택이 지역 + 나이만으로 상위에 올라왔다.
 * Mock 저장소는 같은 조건을 메모리에서 적용한다(isOpenForProfile · canScoreForProfile).
 */

/** 후보를 고를 때 쓰는 회원 조건(매칭 엔진이 보는 항목과 같다). */
export type SupportMatchCriteria = Pick<CareerProfile, "region" | "ageGroup" | "desiredJobCategories" | "interestTags">;

/** 조건 하나에 넣을 값 상한 — 요청 주소가 너무 길어지지 않게. */
export const SUPPORT_MATCH_VALUE_LIMIT = 20;

function limited(values: readonly string[] | undefined): string[] {
  return [...new Set((values ?? []).filter(Boolean))].slice(0, SUPPORT_MATCH_VALUE_LIMIT);
}

/**
 * 매칭 엔진(matchSupportProgramsForProfile)이 점수를 줄 수 있는 지원금인지.
 * 엔진은 연령대 · 지역(target_regions) · 희망 직종 · 관심 태그 중 하나라도 겹쳐야 0점보다 크게 준다.
 * 하나도 안 겹치면 어차피 추천에 안 오르므로 후보에서 뺀다.
 */
export function canScoreForProfile(program: SupportProgram, criteria: SupportMatchCriteria): boolean {
  const has = (list: readonly string[] | undefined, value: string | undefined) => Boolean(value && list?.includes(value));
  const overlaps = (mine: string[], theirs: readonly string[] | undefined) => mine.some((v) => theirs?.includes(v));
  return (
    has(program.targetAgeGroups, criteria.ageGroup) ||
    has(program.targetRegions, criteria.region) ||
    overlaps(limited(criteria.desiredJobCategories), program.relatedJobCategories) ||
    // 태그는 '#' 유무를 빼고 비교한다(엔진과 같다).
    overlaps(limited(normalizeInterestTags(criteria.interestTags)), normalizeInterestTags(program.tags))
  );
}

/**
 * 제도 지역과 회원 지역 견주기. target_regions(지역 목록)를 먼저 보고, 비어 있으면 region_scope(대표 지역 한 칸)를 본다.
 * "전남광주통합특별시" 제도는 대표 지역이 전남이어도 목록이 ['gwangju','jeonnam']이라 광주 회원도 맞는다(12-10).
 *   national   전국 대상
 *   open       지역을 모르는 제도(지역으로 거르지 않는다)
 *   unknown    제도 지역은 있는데 회원 지역을 모른다
 *   match / mismatch
 */
export type SupportRegionStatus = "national" | "open" | "unknown" | "match" | "mismatch";

export function supportRegionStatus(
  program: Pick<SupportProgram, "regionScope" | "targetRegions">,
  region: string | undefined,
): SupportRegionStatus {
  if (program.regionScope === "national") return "national";
  const regions: readonly string[] =
    program.targetRegions && program.targetRegions.length > 0 ? program.targetRegions : program.regionScope ? [program.regionScope] : [];
  if (regions.length === 0) return "open";
  if (!region) return "unknown";
  return regions.includes(region) ? "match" : "mismatch";
}

/**
 * 지금 신청할 수 있는 개인 대상 지원금인지
 * (게시 중 · 사용 중 · 관련도 기준 이상 · 마감 안 지남 · 기업 전용 아님 · 회원 지역 또는 전국).
 */
export function isOpenForProfile(program: SupportProgram, criteria: SupportMatchCriteria, nowIso: string): boolean {
  if (program.status !== "published" || !program.isActive) return false;
  if ((program.careerRelevanceScore ?? 0) < CAREER_RELEVANCE_THRESHOLD) return false;
  if (program.applicationEndAt && program.applicationEndAt < nowIso) return false;
  if (program.audience === "business") return false;
  // 지역 목록(target_regions)을 먼저 본다 — 광주 · 전남 둘 다 열린 제도(12-10).
  if (supportRegionStatus(program, criteria.region) === "mismatch") return false;
  return true;
}

/** jsonb 배열 열에 이 값이 들어 있는지(cs = @>) — or 조건 한 칸. */
function jsonbContains(column: string, value: string): string {
  return `${column}.cs.${quotePostgrestValue(JSON.stringify([value]))}`;
}

/**
 * canScoreForProfile 을 DB 거르기(or=...)로 옮긴 것. 겹칠 값이 하나도 없으면 null(= 후보 없음).
 * 값에 괄호 · 쉼표가 있어도 문법이 깨지지 않게 따옴표로 감싼다.
 */
export function supportScoreOrFilter(criteria: SupportMatchCriteria): string | null {
  const parts: string[] = [];
  if (criteria.ageGroup) parts.push(jsonbContains("target_age_groups", criteria.ageGroup));
  if (criteria.region) parts.push(jsonbContains("target_regions", criteria.region));
  for (const category of limited(criteria.desiredJobCategories)) {
    parts.push(jsonbContains("related_job_categories", category));
  }
  // 회원 태그는 '#' 를 뗀 낱말로 묻고, 지원금 쪽에 '#' 붙은 꼴로 저장된 것도 걸리게 두 꼴 다 묻는다(데이터는 안 고친다).
  for (const tag of limited(normalizeInterestTags(criteria.interestTags))) {
    parts.push(jsonbContains("tags", tag));
    parts.push(jsonbContains("tags", `#${tag}`));
  }
  return parts.length > 0 ? parts.join(",") : null;
}

/**
 * isOpenForProfile 의 지역 조건을 DB 거르기로. 회원 지역이 없으면 null(지역으로 거르지 않음).
 * 대표 지역이 달라도 지역 목록(target_regions)에 회원 지역이 있으면 후보다(광주 회원 ↔ 대표 지역 전남인 통합특별시 제도).
 */
export function supportRegionOrFilter(criteria: SupportMatchCriteria): string | null {
  if (!criteria.region) return null;
  return `region_scope.is.null,region_scope.eq.national,region_scope.eq.${quotePostgrestValue(criteria.region)},${jsonbContains("target_regions", criteria.region)}`;
}

/** isOpenForProfile 의 마감 조건을 DB 거르기로(마감일이 없거나 아직 안 지남). */
export function supportNotEndedOrFilter(nowIso: string): string {
  return `application_end_at.is.null,application_end_at.gte.${quotePostgrestValue(nowIso)}`;
}
