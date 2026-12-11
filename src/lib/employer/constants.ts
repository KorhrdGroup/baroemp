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

/**
 * 연도별 최저시급(원). 시급 공고는 이보다 낮으면 저장을 막고, 일급 · 월급은 안내만 한다(정책 4).
 * ★ 매년 8월 5일 전후 고용노동부가 다음 해 최저임금을 고시한다 → 고시되면 바로 다음 해 값을 넣을 것(늦어도 12월 안).
 *   넣지 않으면 1월 1일부터 지난해 값으로 검사해 새 최저시급보다 낮은 시급 공고가 통과한다(서버 로그에 경고가 남는다).
 */
export const MIN_HOURLY_WAGE: Record<number, number> = { 2026: 10320 };

const warnedMissingYears = new Set<number>();

/** 그 해 최저시급. 표에 없는 해(새해에 값을 아직 안 넣음)는 가장 최근 해 값을 쓰고 서버 로그에 한 번 경고한다. */
export function minHourlyWageFor(year: number): number {
  if (MIN_HOURLY_WAGE[year]) return MIN_HOURLY_WAGE[year];
  const years = Object.keys(MIN_HOURLY_WAGE).map(Number).sort((a, b) => a - b);
  const past = years.filter((y) => y <= year);
  const used = past.length > 0 ? past[past.length - 1] : years[0];
  if (typeof window === "undefined" && !warnedMissingYears.has(year)) {
    warnedMissingYears.add(year);
    console.warn(
      `[employer] 최저시급 표(MIN_HOURLY_WAGE)에 ${year}년 값이 없어 ${used}년 값(${MIN_HOURLY_WAGE[used]}원)으로 검사합니다. src/lib/employer/constants.ts 에 ${year}년 값을 넣어 주세요.`,
    );
  }
  return MIN_HOURLY_WAGE[used];
}

/**
 * 9월부터 12월까지(다음 해 최저임금이 고시된 뒤) 표에 다음 해 값이 없으면 서버 로그에 한 번 경고한다.
 * kstYearMonth: 한국 날짜 기준 [연, 월].
 */
export function warnIfNextYearWageMissing([year, month]: [number, number]): void {
  if (typeof window !== "undefined" || month < 9 || MIN_HOURLY_WAGE[year + 1] || warnedMissingYears.has(year + 1)) return;
  warnedMissingYears.add(year + 1);
  console.warn(
    `[employer] 최저시급 표(MIN_HOURLY_WAGE)에 내년(${year + 1}년) 값이 아직 없어요. 고시된 값을 src/lib/employer/constants.ts 에 넣어 주세요(1월 1일부터 필요).`,
  );
}

/** 사장님 이용 규칙 문구가 바뀌면 올린다. employer_businesses.rules_version 에 남는다. */
export const EMPLOYER_RULES_VERSION = "2026-12-10";

/** 근무 시간을 정하지 않은 공고에 쓰는 말(정책 3: 근무 시간은 필수지만 "시간 협의"를 고를 수 있다). */
export const WORK_HOURS_NEGOTIABLE = "시간 협의";

/** 게시 전 거르기에서 확인 대기로 걸린 공고의 숨김 사유(jobs.hidden_reason, 0120). 관리자가 승인(숨김 풀기)하면 게시된다. */
export const PENDING_REVIEW = "pending_review";

/** 사장님이 지원자를 신고할 때 고르는 사유(DB 0126 applicant_reports.reason 과 같은 값). 12/11 스토어 검수 */
export const APPLICANT_REPORT_REASONS = {
  fake: "거짓 정보 · 남의 이력서",
  abuse: "욕설 · 괴롭힘 · 위협",
  spam: "광고 · 장난 지원",
  other: "기타",
} as const;
export type ApplicantReportReason = keyof typeof APPLICANT_REPORT_REASONS;
