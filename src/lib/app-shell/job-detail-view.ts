/*
  앱 공고 상세(확정안 detail-views.tsx DetailB v="final" + detail.tsx ApplyBar, 12/9 6차)의 순수 계산.
  화면 조각 없이 값만 다뤄 시험할 수 있게 따로 둔다. 테스트: job-detail-view.test.ts (node --import tsx --test)
*/
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { readWorkHours } from "@/features/app-ui/app-home-rows";

/**
 * 근무 시간 칸. 시각 두 개짜리 원문은 "09:00~18:00"으로 다듬고(목록 카드와 같다), 구간이 여럿이면("평일 9:00~18:00, 토 9:00~13:00")
 * 뒤 구간이 사라지지 않게 원문 그대로(12/9 리뷰). 시각을 못 읽어도 원문.
 */
export function appJobHoursText(raw: string | null | undefined): string {
  const text = raw?.replace(/\s+/g, " ").trim() ?? "";
  if (!text) return "";
  const times = text.match(/\d{1,2}:\d{2}|\((?:오전|오후|정오)\)\s*\d{1,2}시/g)?.length ?? 0;
  return times > 2 ? text : readWorkHours(text) || text;
}

/** 공고 출처 이름(모집 요강 "공고 출처" 칸). 웹 상세 jobSourceLabel 과 같은 이름. 출처 값이 없는 공고는 칸을 빼도록 "" */
export function appJobSourceLabel(externalSource?: string | null): string {
  if (!externalSource) return "";
  if (externalSource === "work24") return "고용24";
  if (externalSource === "ssis_welfare") return "한국사회보장정보원(사회복지시설)";
  if (externalSource === EMPLOYER_SOURCE) return "사장님 직접";
  return "외부";
}

/**
 * 지원 기록을 남긴 뒤의 단추 글자(확정안: "고용24에서 지원하기"). 전화 공고는 "전화로 지원하기".
 * 출처 이름이 긴 곳(사회복지시설) · 모르는 곳은 "원본 공고에서 지원하기"로 짧게.
 */
export function appJobGoSourceText(externalSource: string | null | undefined, sourceUrl: string | null | undefined): string {
  if (sourceUrl?.startsWith("tel:")) return "전화로 지원하기";
  if (externalSource === "work24") return "고용24에서 지원하기";
  return "원본 공고에서 지원하기";
}

/** 지원 기록 뒤 안내 줄의 "어디서 마무리하나"(확정안: "실제 지원은 고용24에서 마무리해 주세요") */
export function appJobFinishWhere(externalSource: string | null | undefined, sourceUrl: string | null | undefined): string {
  if (sourceUrl?.startsWith("tel:")) return "전화로";
  if (externalSource === "work24") return "고용24에서";
  return "원본 공고에서";
}

/**
 * 모집 요강 "마감일" 칸(확정안 deadlineOf): 마감일이 있으면 "2026-12-20 (D-4)", 없으면 "상시 채용".
 * label 은 목록 카드와 같은 마감 글자(deadlineLabel: D-4 · 오늘 마감 · 마감).
 */
export function appJobDeadlineText(applyDeadline: string | null | undefined, label: string): string {
  return applyDeadline ? `${applyDeadline.slice(0, 10)} (${label})` : "상시 채용";
}

/** 경력 라벨은 값이 없으면 "-" 를 돌려준다. 화면에는 빈칸으로(그 줄을 뺀다) */
export function blankDash(value: string | null | undefined): string {
  return !value || value.trim() === "-" ? "" : value;
}

/**
 * 근무 위치 작은 지도(확정안 WorkMap)에 쓸 좌표. 숫자이고 우리나라 둘레(위도 33~39 · 경도 124~132) 안일 때만 — 0 · 뒤바뀐 값은 지도를 띄우지 않는다
 */
export function appJobCoords(lat: number | null | undefined, lng: number | null | undefined): { lat: number; lng: number } | undefined {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  return lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132 ? { lat, lng } : undefined;
}

/** 앱 공고 상세에 넘기는 값(공고 전체를 화면에 넘기지 않는다). 만드는 곳: (site)/jobs/[id]/page.tsx AppDetail */
export interface AppJobDetailData {
  id: string;
  title: string;
  company: string;
  /** 머리 줄 "회사 · 경기 수원시"(목록 카드와 같은 줄임) */
  location: string;
  /** 꼬리표(목록 카드와 같은 기준: 근무 형태 · 직종 · 공공 일자리 · 경력 무관) */
  tags: string[];
  /** 마감 꼬리표(D-4 · 오늘 마감 · 상시채용) */
  deadline: string;
  /** 7일 안 마감이면 빨갛게 */
  urgent: boolean;
  /** 마감일이 지났거나 내려간 공고(외부 공고의 지원 단추를 "마감된 공고예요"로) */
  closed: boolean;
  /** 근무 조건: 급여("월급 250만원") · 요일 · 시간 · 일하는 곳(주소 전체) */
  pay: string;
  days: string;
  hours: string;
  place: string;
  /** 근무지 좌표(appJobCoords 를 거친 것). 있을 때만 근무 조건 카드 아래 작은 지도 */
  coords?: { lat: number; lng: number };
  /** 핀 그림용 직종 코드 */
  category?: string;
  /** 모집 요강 */
  workType: string;
  career: string;
  education: string;
  deadlineText: string;
  /** 우대 · 필요 자격 이름들("요양보호사 · 운전면허 1종", 웹 상세 "우대·필요 자격") */
  qualifications: string;
  sourceLabel: string;
  /** 상세 설명 · 필요 자격 · (사장님 공고) 우대 사항 */
  description: string;
  qualificationRequirements: string;
  requirements: string;
  externalSource?: string;
  sourceUrl?: string;
  /** 사장님 공고의 담당자 이름(회원에게만) */
  contactName?: string;
  /** 숨김 공고(주인 · 관리자 · 테스트 계정만 봄)의 사유 */
  hiddenLabel?: string;
}

/** 사장님 직접 공고의 바로 지원 상태(웹 상세 directApply 와 같다). 외부 공고는 null */
export interface AppDirectApply {
  canApply: boolean;
  myStatus: string | null;
  hidden: boolean;
  isOwner: boolean;
  /** 보는 회원이 이 사장님을 "공고 안 보기"로 차단함(설계 4-2) */
  blocked?: boolean;
}

/** 사회복지시설 공고 자료를 내주는 곳(한국사회보장정보원, 공공데이터포털 15001848). 공고마다 원문 화면은 없다 */
export const WELFARE_JOB_DATA_URL = "https://www.data.go.kr/data/15001848/openapi.do";
