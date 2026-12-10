/*
  앱 직업진단(확정안 assessment.tsx, 12/9 10차)의 순수 계산. 화면은 features/app-ui/app-assessment*.tsx.
  질문 · 점수 · 저장 · 결과 계산은 운영 것(assessment-ai · assessment-engine)을 그대로 쓰고, 여기서는 보여 줄 모양만 만든다.
  - 시작 화면 "지금까지 해 온 일" 빠른 고르기 → 운영 고정 문항 "지금까지 가장 오래 일한 분야는?"(order_index 6) 의 같은 선택지를 미리 골라 둔다
  - 질문 화면 진행 막대: 확정안은 묶음마다 한 칸(칸 안에서 찬다). 운영 진단의 세 단계(기본 정보 · 맞춤 질문 · 마무리)를 그 칸으로
  - 결과 화면: 지금 바로 지원할 수 있는 직업 셋 → 준비하면 열리는 직업 둘(웹 결과와 같은 두 갈래, splitRecommendationTracks)
  테스트: assess-view.test.ts (node --import tsx --test)
*/
import { splitRecommendationTracks } from "@/features/assessment/recommendation-tracks";
import { isPreferredQualification, qualificationName } from "@/lib/qualification";
import type { OccupationRecommendation } from "@/types";

/* ───────── 시작 화면 빠른 고르기 ───────── */

/** 고정 문항 "지금까지 가장 오래 일한 분야는 무엇인가요?"의 order_index(0017 seed) */
export const FIELD_ORDER_INDEX = 6;

/** 확정안 QUICK(웹 소개 화면과 같은 여섯) → 그 문항의 선택지 글 */
export const ASSESS_QUICK: { label: string; field: string }[] = [
  { label: "요양보호·돌봄", field: "복지/돌봄" },
  { label: "사무·행정", field: "사무/행정" },
  { label: "조리·급식", field: "생산/현장" },
  { label: "매장판매·서비스", field: "서비스" },
  { label: "교육·보육", field: "교육" },
  { label: "처음이에요", field: "주부/경력단절" },
];

/** 빠른 고르기로 시작하는 주소(로그인 뒤 돌아올 곳으로도 쓴다) */
export function assessStartHref(field?: string): string {
  return field ? `/assessment/ai?${new URLSearchParams({ field })}` : "/assessment/ai";
}

type QuestionLike = { id: string; orderIndex: number; answerType: string; options?: { id: string; optionText: string }[] };

/** ?field= 로 왔을 때 미리 골라 둘 답. 문항 · 선택지가 없거나 글이 다르면 null(그냥 빈 채로 시작) */
export function prefillFieldAnswer(questions: QuestionLike[], field: string | undefined | null): { questionId: string; optionId: string } | null {
  if (!field) return null;
  const q = questions.find((x) => x.orderIndex === FIELD_ORDER_INDEX && x.answerType === "SINGLE");
  const o = q?.options?.find((x) => x.optionText.trim() === field.trim());
  return q && o ? { questionId: q.id, optionId: o.id } : null;
}

/* ───────── 질문 화면 진행 ───────── */

export const ASSESS_STAGES = ["기본 정보", "맞춤 질문", "마무리"] as const;

export interface AssessStageView {
  /** 지금 단계(0 기본 정보 · 1 맞춤 질문 · 2 마무리) */
  stage: number;
  /** 단계마다 한 칸: 이 단계의 문항 수 · 지금까지 지나온(지금 문항 포함) 수 */
  segments: { label: string; done: number; total: number }[];
  /** 이 단계 안에서 몇 번째 / 모두 몇 개 */
  nth: number;
  inStage: number;
}

/**
 * 고정 문항 → 맞춤 질문 → 마무리(section "required") 차례에서 지금 자리.
 * 맞춤 질문을 받기 전(고정 문항 중)에는 followupCount 개(끝의 closingDefault 개가 마무리)로 셈한다 — 운영 화면의 전체 수와 같은 셈.
 */
export function assessStageView(input: {
  fixedCount: number;
  followups: { section?: string }[];
  followupCount: number;
  inFollowup: boolean;
  index: number;
  closingDefault?: number;
}): AssessStageView {
  const closingDefault = input.closingDefault ?? 2;
  const later: number[] = input.followups.length
    ? input.followups.map((q) => (q.section === "required" ? 2 : 1))
    : Array.from({ length: Math.max(0, input.followupCount) }, (_, k) => (k >= input.followupCount - closingDefault ? 2 : 1));
  const order = [...Array.from({ length: input.fixedCount }, () => 0), ...later];
  const pos = Math.min(order.length - 1, Math.max(0, (input.inFollowup ? input.fixedCount : 0) + input.index));
  const stage = order[pos] ?? 0;
  const segments = ASSESS_STAGES.map((label, k) => ({
    label,
    total: order.filter((s) => s === k).length,
    done: order.slice(0, pos + 1).filter((s) => s === k).length,
  }));
  return { stage, segments, nth: segments[stage].done, inStage: segments[stage].total };
}

/* ───────── 결과 화면 ───────── */

/** 이름 뒤 "예요 / 이에요"(받침이 있으면 이에요). 괄호 · 기호로 끝나면 마지막 한글 글자로 본다 */
export function withCopula(name: string): string {
  const last = [...name].reverse().find((ch) => ch >= "가" && ch <= "힣");
  if (!last) return `${name}이에요`;
  return (last.charCodeAt(0) - 0xac00) % 28 === 0 ? `${name}예요` : `${name}이에요`;
}

/** 적합도 색(확정안 fitTone: 매우 잘 맞아요 초록 · 잘 맞아요 파랑 · 그 아래 주황). 운영 결과의 등급을 그대로 쓴다 */
export type AssessTone = "great" | "good" | "fair";
export function assessTone(grade: OccupationRecommendation["grade"]): AssessTone {
  return grade === "매우 잘 맞아요" ? "great" : grade === "잘 맞아요" ? "good" : "fair";
}

/** 일자리 찾기에 넘길 검색어(웹 결과 jobSearchKeyword 와 같은 규칙: 괄호 안이 있으면 그것) */
export function assessJobsKeyword(occupationName: string): string {
  return occupationName.match(/\(([^)]+)\)/)?.[1]?.trim() || occupationName;
}

/** 공고 보기 주소(웹 결과와 같다: 내 지역에 공고가 없으면 전국) */
export function assessJobsHref(occupationName: string, count: number): string {
  return `/jobs?keyword=${encodeURIComponent(assessJobsKeyword(occupationName))}${count > 0 ? "" : "&region=all"}`;
}

/** 직업진단 결과의 "준비하러 가기" → 상담 신청(확정안: about=자격 이름으로 미리 채움) */
export function consultAboutHref(about: string): string {
  return `/consulting?${new URLSearchParams({ about })}`;
}

export interface AssessReadyItem {
  occupationId: string;
  name: string;
  score: number;
  grade: OccupationRecommendation["grade"];
  tone: AssessTone;
  /** 왜 추천되었나요(확정안처럼 둘까지) */
  why: string[];
  /** 직종 그림에 쓸 워크넷 코드 */
  code?: string;
  jobCount: number;
  jobsHref: string;
}

export interface AssessLaterItem {
  occupationId: string;
  name: string;
  /** 준비 트랙은 총점에 자격 감점이 섞여 있어 성향 적합도를 보인다(웹 결과와 같다) */
  fit: number;
  /** 아직 없는 필수 자격 이름 */
  missing: string[];
  /** 직종 그림에 쓸 워크넷 코드(지금 지원할 수 있는 직업 카드와 같은 그림) */
  code?: string;
  course?: { contentId: string; title: string };
  consultHref: string;
}

/** 웹 결과와 같은 두 갈래에서 앱 확정안 수만큼(지금 셋 · 준비 둘) */
export function appAssessResult(
  recommendations: OccupationRecommendation[],
  jobCounts: Record<string, { total: number } | undefined>,
): { ready: AssessReadyItem[]; later: AssessLaterItem[] } {
  const { ready, preparation } = splitRecommendationTracks(recommendations);
  return {
    ready: ready.slice(0, 3).map((r) => {
      const n = jobCounts[r.occupationId]?.total ?? 0;
      return {
        occupationId: r.occupationId,
        name: r.occupationName,
        score: r.totalScore,
        grade: r.grade,
        tone: assessTone(r.grade),
        why: r.reasons.slice(0, 2),
        code: r.jobCategoryCode,
        jobCount: n,
        jobsHref: assessJobsHref(r.occupationName, n),
      };
    }),
    later: preparation.slice(0, 2).map((r) => {
      const missing = r.requiredQualifications.filter((q) => !isPreferredQualification(q) && r.missingConditions.includes(q)).map(qualificationName);
      const c = r.readinessProjection?.[0];
      return {
        occupationId: r.occupationId,
        name: r.occupationName,
        fit: r.dimensionFitScore,
        missing,
        code: r.jobCategoryCode,
        course: c ? { contentId: c.contentId, title: c.contentTitle } : undefined,
        consultHref: consultAboutHref(missing[0] ?? r.occupationName),
      };
    }),
  };
}
