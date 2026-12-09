/**
 * 관심 태그 비교용 정규화 — 앞의 '#' 를 뗀다.
 *
 * 회원 쪽 태그는 저장 경로에 따라 '#교육지원관심'(support-interest.service · job-interest.service 승격)처럼
 * '#' 가 붙어 있고, 진단 태그와 지원금 보강 태그(support-enrichment)는 '#' 없이 저장된다.
 * 글자가 같아야 점수를 주는 매칭 엔진 · 후보 조회에서 양쪽을 이걸로 맞춘다. 저장된 데이터와 화면 표시는 건드리지 않는다.
 */
export function normalizeInterestTag(tag: string): string {
  return tag.trim().replace(/^#+/, "");
}

/** 정규화 + 빈 값 · 중복 제거. */
export function normalizeInterestTags(tags: readonly string[] | undefined): string[] {
  return [...new Set((tags ?? []).map(normalizeInterestTag).filter(Boolean))];
}
