import { deriveSupportEnrichment } from "@/lib/support/support-enrichment";
import type { NormalizedSupportProgram } from "./types";

/**
 * 동기화 직전에 매칭용 칸(대상 연령대 · 지역 · 관련 직종 · 태그 · 신청 시작/마감)을 원문 규칙으로 채운다.
 * Provider 가 이미 값을 준 칸(Mock 등)은 그 값을 쓰고, 비어 있는 칸만 규칙 값으로 채운다. 태그는 둘을 합친다.
 * category · targetAgeMin/Max(supportConditions)가 정해진 뒤에 불러야 한다.
 */
export function applySupportEnrichment(program: NormalizedSupportProgram): NormalizedSupportProgram {
  const derived = deriveSupportEnrichment({
    title: program.title,
    summary: program.summary,
    targetDescription: program.targetDescription,
    applicationPeriod: program.applicationPeriod,
    category: program.category,
    regionScope: program.regionScope,
    organizationName: program.organizationName,
    targetAgeMin: program.targetAgeMin,
    targetAgeMax: program.targetAgeMax,
  });
  const nonEmpty = <T>(own: T[] | undefined, fallback: T[]): T[] => (own && own.length > 0 ? own : fallback);
  return {
    ...program,
    targetAgeGroups: nonEmpty(program.targetAgeGroups, derived.targetAgeGroups),
    targetRegions: nonEmpty(program.targetRegions, derived.targetRegions),
    relatedJobCategories: nonEmpty(program.relatedJobCategories, derived.relatedJobCategories),
    tags: [...new Set([...(program.tags ?? []), ...derived.tags])],
    applicationStartAt: program.applicationStartAt ?? derived.applicationStartAt,
    applicationEndAt: program.applicationEndAt ?? derived.applicationEndAt,
  };
}
