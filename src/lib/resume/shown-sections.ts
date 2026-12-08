import type { ResumeSectionCode } from "@/types";

/** 고른 항목도 양식도 없을 때 쓰는 기본 순서. */
export const DEFAULT_SECTION_ORDER: ResumeSectionCode[] = [
  "BASIC_INFO",
  "SUMMARY",
  "EXPERIENCE",
  "EDUCATION",
  "QUALIFICATION",
  "TRAINING",
  "SKILLS",
  "PROJECT",
  "ACTIVITY",
];

/**
 * 이력서 문서(미리보기 · 인쇄 · 사장님께 보내는 사본)에 싣는 항목과 순서.
 * 고른 항목이 있으면 그것, 없으면 양식의 항목, 둘 다 없으면 기본 순서.
 */
export function resolveShownSections(
  sectionCodes?: ResumeSectionCode[] | null,
  templateSections?: ResumeSectionCode[] | null,
): ResumeSectionCode[] {
  if (sectionCodes?.length) return sectionCodes;
  if (templateSections?.length) return templateSections;
  return DEFAULT_SECTION_ORDER;
}
