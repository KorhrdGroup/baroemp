"use server";

import {
  completeAssessmentSession,
  findResumableSession,
  logContentRecommendationClicked,
  logOccupationResultClicked,
  startAssessmentSession,
  submitAssessmentAnswer,
} from "@/features/assessment-engine/assessment-service";
import { getCurrentUser } from "@/lib/auth/session";
import { isSessionOwner } from "@/lib/auth/session-ownership";
import { getAssessmentSessionRepository } from "@/lib/repositories";

/**
 * userId는 클라이언트 입력을 신뢰하지 않고 항상 서버 세션(getCurrentUser)에서 도출한다.
 * /assessment는 Member-first 보호 Route이므로 정상 Flow에서는 항상 로그인 사용자여야 하지만,
 * 방어적으로 세션이 없는 경우 anonymousId만으로도 동작하게 유지한다 (기존 anonymous 호환).
 */
/** 하다 만 진단이 있으면 이어하기 안내에 쓸 정보를 돌려준다. */
export async function getResumableAssessmentAction(params: { anonymousId?: string }): Promise<{
  sessionId: string;
  currentStep: number;
  totalSteps: number;
  updatedAt: string;
} | null> {
  const user = await getCurrentUser();
  const session = await findResumableSession({
    userId: user?.id,
    anonymousId: user ? undefined : params.anonymousId,
  });
  return session
    ? {
        sessionId: session.id,
        currentStep: session.currentStep,
        totalSteps: session.totalSteps,
        updatedAt: session.updatedAt,
      }
    : null;
}

export async function startAssessmentSessionAction(params: { anonymousId?: string }) {
  const user = await getCurrentUser();
  const { session, assessment } = await startAssessmentSession({
    userId: user?.id,
    // 회원 진단에는 브라우저 번호를 남기지 않는다. 남기면 공용 PC 에서 다음 사람이 같은 번호로 보거나 가져갈 길이 생긴다.
    anonymousId: user ? undefined : params.anonymousId,
  });
  return { sessionId: session.id, assessmentId: assessment.id };
}

/** 화면이 넘긴 세션 번호가 지금 사람의 검사인지 확인한다. 남의 검사에 답을 넣거나 완료시키지 못하게. */
async function assertOwnAssessmentSession(sessionId: string): Promise<void> {
  const session = await getAssessmentSessionRepository().findById(sessionId);
  if (!session || !(await isSessionOwner(session))) throw new Error("검사 세션을 찾을 수 없습니다.");
}

export async function submitAssessmentAnswerAction(params: {
  sessionId: string;
  questionId: string;
  optionId?: string;
  optionIds?: string[];
  rawValue?: unknown;
}) {
  await assertOwnAssessmentSession(params.sessionId);
  const session = await submitAssessmentAnswer(params);
  return { currentStep: session.currentStep, currentSection: session.currentSection, status: session.status };
}

export async function completeAssessmentSessionAction(sessionId: string) {
  await assertOwnAssessmentSession(sessionId);
  const result = await completeAssessmentSession(sessionId);
  return { resultId: result.id, sessionId: result.sessionId };
}

/**
 * userId 파라미터는 하위호환을 위해 시그니처만 유지하고 실제로는 사용하지 않는다 (클라이언트가
 * 임의의 userId로 활동 로그를 남기는 것을 방지). 항상 서버 세션에서 다시 조회한다.
 */
export async function trackOccupationResultClickAction(
  sessionId: string,
  occupationId: string,
  _userId?: string,
  anonymousId?: string,
) {
  const user = await getCurrentUser();
  await logOccupationResultClicked(sessionId, occupationId, user?.id, user ? undefined : anonymousId);
}

export async function trackContentRecommendationClickAction(
  sessionId: string,
  contentId: string,
  _userId?: string,
  anonymousId?: string,
) {
  const user = await getCurrentUser();
  await logContentRecommendationClicked(sessionId, contentId, user?.id, user ? undefined : anonymousId);
}
