/** 사장님 보드 공통 값. 설계: docs/superpowers/specs/2026-12-08-employer-board-design.md */

/** jobs.external_source 값. 수집기(work24 · ssis_welfare)와 겹치지 않게 따로 둔다. */
export const EMPLOYER_SOURCE = "employer_board";

export const DEADLINE_DEFAULT_DAYS = 30;
export const DEADLINE_MAX_DAYS = 60;
/** 이력서 사본은 공고 마감일 + 이 날짜 수가 지나면 지운다(약 6개월). */
export const SNAPSHOT_KEEP_DAYS = 183;
/** 같은 공고 신고가 이만큼 쌓이면 자동으로 숨긴다. */
export const REPORT_HIDE_THRESHOLD = 3;
/** 같은 공고의 새 지원자 문자는 이 분 안에 다시 보내지 않는다. */
export const NOTIFY_THROTTLE_MINUTES = 10;

/** 동의 문구가 바뀌면 올린다. direct_applications.consent_text_version 에 남는다. */
export const DIRECT_APPLY_CONSENT_VERSION = "2026-12-08b";

export function directApplyConsentText(businessName: string): string {
  return [
    `받는 곳: ${businessName}(이 공고를 올린 사업자)`,
    "보내는 항목: 이름, 연락처, 이메일, 생년월일, 사는 지역(시 · 군 · 구까지), 고른 이력서의 내용(희망 직무 · 자기소개 · 학력 · 경력 · 자격증(번호 포함) · 교육 · 기술 · 수상 · 프로젝트 · 활동 · 봉사 · 어학)",
    "목적: 채용 검토와 연락",
    "보관 기간: 공고 마감일로부터 6개월. 지원을 취소하면 사장님 화면에서 바로 사라져요.",
    "동의하지 않으면 이 공고에 바로 지원할 수 없어요.",
  ].join("\n");
}

export const REPORT_REASONS = {
  personal_info: "연락처 · 개인정보를 따로 요구해요",
  money: "돈(교육비 · 보증금 등)을 요구해요",
  mismatch: "내용이 실제와 달라요",
  other: "기타",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
