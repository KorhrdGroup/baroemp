import type { ISODateString, Region } from "./common";

export type AppRole = "USER" | "CONSULTANT" | "ADMIN" | "SUPER_ADMIN";

export interface Profile {
  id: string;
  name?: string;
  phone?: string;
  email?: string;
  birthYear?: number;
  gender?: string;
  regionSido?: Region | string;
  regionSigungu?: string;
  role: AppRole;
  marketingConsent: boolean;
  marketingConsentAt?: ISODateString;
  privacyConsentAt?: ISODateString;
  /**
   * 외부 AI(Anthropic Claude, 미국)로 이력서 · 자기소개서 · 진단 답변을 보내는 데 동의한 시각(profiles.ai_consent_at).
   * 없으면 미동의 — AI 기능을 처음 쓸 때 묻는다. 철회하면 비운다.
   */
  aiConsentAt?: ISODateString;
  /**
   * 동의 칸(0121). 문자열 = 동의 시각, null = 아직 안 함(또는 철회), undefined = 칸을 못 읽음(0121 적용 전 · Mock 시드).
   * - termsAgreedAt · termsVersion: 이용약관 동의(동의 화면 /consent · 이메일 가입). 비어 있으면 동의 화면으로 보낸다.
   * - privacyAgreedAt: 개인정보 수집·이용을 화면에서 실제로 체크한 시각(privacyConsentAt 은 가입 시각 그대로 — 의미 유지).
   * - locationConsentAt: 위치기반서비스 이용약관 동의.
   */
  termsAgreedAt?: ISODateString | null;
  termsVersion?: string | null;
  privacyAgreedAt?: ISODateString | null;
  locationConsentAt?: ISODateString | null;
  /** 테스트 계정 표시(profiles.is_test). 통계 · 영업 리드 · 업셀링 숫자에서 빠진다. */
  isTestAccount?: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  lastActiveAt?: ISODateString;
}

export interface UserAcquisition {
  id: string;
  userId: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  /** 가입 직후 회원이 고른 "어떻게 알고 오셨어요?" 답(lib/acquisition/channels.ts) */
  selfSource?: string;
  /** 답하거나 건너뛴 시각. 있으면 다시 묻지 않는다 */
  selfSourceAt?: ISODateString;
  landingPage?: string;
  referrer?: string;
  firstTouchAt: ISODateString;
  lastTouchAt: ISODateString;
}

export interface AdminUserListItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  ageGroup: string;
  region: string;
  employmentStatus: string;
  /** 유입 경로 이름(기록된 경로, 없으면 회원 답). 둘 다 없으면 "-" */
  signupChannel: string;
  /** 어디서 가입했는지: 웹 · 아이폰 앱 · 안드로이드 앱 */
  signupPlatform?: string;
  joinedAt: string;
  leadGrade: "A" | "B" | "C" | "D";
  leadScore?: number;
  /** 스펙 24/27번: Primary Interest (Lead.interestedJobLabel과 동일한 값). */
  primaryInterest?: string;
  /** 스펙 31번: Lead Grade와 별개로 표시해야 하는 마케팅 수신 동의 여부. */
  marketingConsent?: boolean;
  lastActiveAt?: string;
  /**
   * 테스트 계정 여부: profiles.is_test(관리자가 회원 상세에서 표시, @baro.local 시드는 처음부터 true) 이거나 직원 · 관리자.
   * 통계 · 영업 리드 · 업셀링 숫자에서 빠지고, 회원 목록에서는 기본으로 숨긴다. 데이터를 지우지는 않는다.
   */
  isTestAccount?: boolean;
  /** 직원 · 관리자 계정(role 이 USER 가 아님) */
  isStaff?: boolean;
}
