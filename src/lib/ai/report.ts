/**
 * AI 결과 신고(12/11 스토어 검수: 구글 플레이 "AI 생성 콘텐츠" 정책 · 애플 1.2).
 * 사유와 기능 이름은 DB(0125_ai_output_reports)의 check 와 같은 값이어야 한다.
 * 서버 · 화면 어디서나 불러 쓸 수 있게 다른 파일을 불러오지 않는다.
 */
export const AI_REPORT_REASONS = {
  offensive: "불쾌하거나 부적절한 내용",
  false: "사실과 다르거나 엉뚱한 내용",
  personal_info: "개인정보가 드러난 내용",
  other: "기타",
} as const;
export type AiReportReason = keyof typeof AI_REPORT_REASONS;

export const AI_REPORT_FEATURES = {
  resume_review: "이력서 AI 점검",
  resume_summary: "이력서 한 줄 소개 AI 작성",
  resume_rewrite: "이력서 담당업무 AI 다듬기",
  cover_letter_draft: "자기소개서 AI 초안",
  cover_letter_review: "자기소개서 AI 다듬기",
} as const;
export type AiReportFeature = keyof typeof AI_REPORT_FEATURES;

/** 신고와 함께 남기는 AI 결과 글의 최대 길이. */
export const AI_REPORT_EXCERPT_MAX = 2000;
/** 신고 사유 설명의 최대 길이. */
export const AI_REPORT_DETAIL_MAX = 500;

export function isAiReportReason(v: unknown): v is AiReportReason {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(AI_REPORT_REASONS, v);
}
export function isAiReportFeature(v: unknown): v is AiReportFeature {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(AI_REPORT_FEATURES, v);
}
