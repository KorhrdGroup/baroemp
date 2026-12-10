import { activityEventLogger } from "@/lib/activity/event-logger";
import {
  findCareerProfileByUserId,
  getMatchResultRepository,
  getSupportAssessmentSessionRepository,
} from "@/lib/repositories";
import { mergeCareerProfileFromAssessment } from "./career-profile-merge.service";
import { getAnonymousCareerSignal } from "./job-search.service";
import { evaluateSupportEligibilityWithRules, type SupportMatchDetail, type SupportMatchProfile } from "./support-eligibility.service";
import { getSupportMatchCatalog, isSupportEnded, type SupportMatchCatalog } from "./support-match-catalog.service";
import type { CareerProfile, CareerProfileInput, SupportAssessmentAnswers, SupportAssessmentSession, SupportProgram } from "@/types";

export interface StartSupportAssessmentInput {
  userId?: string;
  anonymousId?: string;
}

/**
 * Career Profile 재사용 (스펙 8번): 이미 Career Profile / 직업검사 결과가 있는 사용자는
 * 같은 질문을 다시 묻지 않도록 기존 값을 지원금 진단 답변 모양으로 미리 채워준다.
 * 사용자가 화면에서 값을 바꿀 수 있으므로, 여기서는 "기본값"만 제공한다.
 */
export async function getSupportAssessmentPrefill(
  input: StartSupportAssessmentInput,
): Promise<Partial<SupportAssessmentAnswers>> {
  let profile: CareerProfile | undefined;
  if (input.userId) {
    profile = (await findCareerProfileByUserId(input.userId)) ?? undefined;
  } else if (input.anonymousId) {
    profile = await getAnonymousCareerSignal(input.anonymousId);
  }
  if (!profile) return {};

  return {
    ageGroup: profile.ageGroup,
    region: profile.region,
    employmentStatus: profile.employmentStatus,
    desiredStartTiming: profile.desiredStartTiming,
    trainingWillingness: profile.isOpenToTraining === undefined ? undefined : profile.isOpenToTraining ? 4 : 2,
    currentJobCategory: profile.desiredJobCategories?.[0],
    careerBreak: (profile.careerBreakMonths ?? 0) > 0,
    careerBreakMonths: profile.careerBreakMonths,
  };
}

export function toSupportMatchProfile(answers: SupportAssessmentAnswers): SupportMatchProfile {
  return {
    ageGroup: answers.ageGroup,
    birthYear: answers.birthYear,
    employmentInsuranceHistory: answers.employmentInsuranceHistory,
    incomeBand: answers.incomeBand,
    householdTraits: answers.householdTraits,
    region: answers.region,
    employmentStatus: answers.employmentStatus,
    desiredStartTiming: answers.desiredStartTiming,
    trainingWillingness: answers.trainingWillingness,
    currentJobCategory: answers.currentJobCategory,
    careerBreak: answers.careerBreak,
    careerBreakMonths: answers.careerBreakMonths,
  };
}

/**
 * 하다 만 지원금 진단 중 이어서 진행할 수 있는 가장 최근 1건.
 *
 * 지원금 진단은 마지막 제출 때 한 번에 세션을 만들던 구조라, 중간에 나가면 답변이
 * 서버에 남지 않았다. 진행 중 저장(saveSupportAssessmentAnswers)과 짝을 이뤄
 * 중도이탈자가 처음부터 다시 하지 않게 한다.
 */
export async function findResumableSupportSession(params: {
  userId?: string;
  anonymousId?: string;
}): Promise<SupportAssessmentSession | null> {
  if (!params.userId && !params.anonymousId) return null;

  const sessions = await getSupportAssessmentSessionRepository().findAll(
    params.userId ? { userId: params.userId } : { anonymousId: params.anonymousId },
  );

  /*
    마지막으로 끝낸 진단보다 먼저 시작한 진행 중 세션은 묻지 않는다. "처음부터 다시"로 새로 시작해 끝내도
    예전 세션은 in_progress 로 남는데(상태에 '그만둠'이 없다), 그것을 다시 이어하기로 띄우면 안 된다.
    시작 시각으로 비교한다 - updated_at 은 행을 고칠 때마다 DB 트리거가 바꿔 순서가 흔들린다.
  */
  const lastCompletedStart = Math.max(
    0,
    ...sessions.filter((s) => s.status === "completed").map((s) => Date.parse(s.startedAt) || 0),
  );

  return (
    sessions
      .filter((s) => s.status === "in_progress" && (Date.parse(s.startedAt) || 0) > lastCompletedStart && Object.keys(s.answers ?? {}).length > 0)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0] ?? null
  );
}

export async function startSupportAssessment(input: StartSupportAssessmentInput): Promise<SupportAssessmentSession> {
  const prefill = await getSupportAssessmentPrefill(input);
  const session = await getSupportAssessmentSessionRepository().create({
    userId: input.userId,
    anonymousId: input.anonymousId,
    answers: prefill,
  });

  await activityEventLogger.log({
    userId: input.userId,
    anonymousId: input.anonymousId,
    eventType: "support_search_started",
    entityType: "assessment",
    entityId: session.id,
    metadata: { sessionId: session.id },
  });

  return session;
}

export async function saveSupportAssessmentAnswers(
  sessionId: string,
  answers: Partial<SupportAssessmentAnswers>,
): Promise<SupportAssessmentSession | null> {
  const repo = getSupportAssessmentSessionRepository();
  const existing = await repo.findById(sessionId);
  if (!existing) return null;
  return repo.update(sessionId, { answers: { ...existing.answers, ...answers } });
}

/** 결과 화면 · 저장에 쓰는 위 몇 건. 예전(저장본을 읽던 때)과 같은 50건. */
export const SUPPORT_RESULT_LIMIT = 50;

export interface SupportMatchItem {
  program: SupportProgram;
  detail: SupportMatchDetail;
}

/**
 * 진단 답으로 "지금" 지원금 목록에 등급을 매긴다(12-10: 결과는 볼 때마다 새로 계산).
 * 진단 완료(저장) · 웹 결과 · 앱 결과 · 마이페이지 건수가 모두 이 함수 하나로 계산해 서로 어긋나지 않는다.
 * - 대상: 게시 중 · 취업 관련도 기준 이상 · 개인 대상(기업 전용 빼기) · 신청 마감일이 지나지 않은 것(마감일 없는 건 그대로)
 * - 점수가 있거나 등급이 "낮음"이 아닌 것만, 점수 높은 차례(같으면 최신 등록 차례)
 */
export async function computeSupportMatches(
  answers: SupportAssessmentAnswers,
  now: Date = new Date(),
  catalog?: SupportMatchCatalog,
): Promise<SupportMatchItem[]> {
  const { programs: all, rules } = catalog ?? (await getSupportMatchCatalog());
  // 개인 진단이므로 기업(고용주) 전용 제도는 뺀다. 기업 지원은 결과 화면의 별도 칸에서 안내한다.
  const programs = all.filter((p) => (p.audience ?? "personal") !== "business" && !isSupportEnded(p, now));
  const detailByProgramId = evaluateSupportEligibilityWithRules(programs, toSupportMatchProfile(answers), rules);
  return programs
    .map((program) => ({ program, detail: detailByProgramId.get(program.id)! }))
    .filter((m) => m.detail.score > 0 || m.detail.grade !== "LOW")
    .sort((a, b) => b.detail.score - a.detail.score);
}

export interface SupportAssessmentCompletionResult {
  session: SupportAssessmentSession;
  matches: Array<{ program: SupportProgram; detail: SupportMatchDetail }>;
  highCount: number;
  checkRequiredCount: number;
}

function mapCareerProfileUpdateFromAnswers(answers: SupportAssessmentAnswers): CareerProfileInput {
  const update: CareerProfileInput = {};
  if (answers.employmentStatus) update.employmentStatus = answers.employmentStatus;
  if (answers.desiredStartTiming) update.desiredStartTiming = answers.desiredStartTiming;
  if (answers.trainingWillingness !== undefined) update.isOpenToTraining = answers.trainingWillingness >= 3;
  if (answers.region) update.region = answers.region;
  if (answers.ageGroup) update.ageGroup = answers.ageGroup;
  if (answers.careerBreakMonths !== undefined) update.careerBreakMonths = answers.careerBreakMonths;
  if (answers.currentJobCategory) update.desiredJobCategories = [answers.currentJobCategory];
  return update;
}

/**
 * 지원금 진단 완료 처리 (스펙 7~11, 16번).
 *
 * 1. 세션을 completed로 변경
 * 2. 지금 신청할 수 있는 지원제도 전체로 매칭 등급/점수를 계산(computeSupportMatches — 결과 화면과 같은 계산)
 * 3. 위 50건을 match_results(target_type=support_program)에 진단 기록으로 저장(화면은 이 저장본을 읽지 않는다)
 * 4. 로그인 사용자는 답변을 Career Profile에 병합(STEP 3 merge 정책 재사용, 무조건 덮어쓰기 금지)
 * 5. SUPPORT_SEARCH_COMPLETED Activity 기록 (Lead Score 재계산은 호출부의 책임 - 회원가입 전환/서버 액션에서 트리거)
 */
export async function completeSupportAssessment(sessionId: string): Promise<SupportAssessmentCompletionResult | null> {
  const sessionRepo = getSupportAssessmentSessionRepository();
  const session = await sessionRepo.findById(sessionId);
  if (!session) return null;

  const answers = session.answers;
  const matches = await computeSupportMatches(answers);

  /*
    진단 당시 결과를 match_results 에 남긴다. 결과 화면(웹 · 앱) · 마이페이지는 이제 이 저장본을 읽지 않고 볼 때마다
    computeSupportMatches 로 새로 계산한다(기준이 바뀌어도 옛 결과가 남지 않게, 12-10). 저장은 진단 기록 · 비회원→회원 병합
    (identity-link) · 점검 스크립트(scripts/e2e-support-flow*.ts)가 읽어서 그대로 둔다.
  */
  const sourceId = session.userId ?? session.anonymousId ?? "";
  if (sourceId) {
    const matchResultRepo = getMatchResultRepository();
    for (const { program, detail } of matches.slice(0, SUPPORT_RESULT_LIMIT)) {
      await matchResultRepo.create({
        sourceType: "user",
        sourceId,
        userId: session.userId,
        anonymousId: session.userId ? undefined : session.anonymousId,
        targetType: "support_program",
        targetId: program.id,
        score: detail.score,
        grade: detail.grade,
        reasons: detail.reasons,
        detail: {
          matchedConditions: detail.matchedConditions,
          missingConditions: detail.missingConditions,
          checkRequiredConditions: detail.checkRequiredConditions,
        },
        engineVersion: "SUPPORT_ELIGIBILITY_V1",
      });
    }
  }

  const updated = await sessionRepo.update(sessionId, {
    status: "completed",
    completedAt: new Date().toISOString(),
  });

  if (session.userId) {
    await mergeCareerProfileFromAssessment(session.userId, mapCareerProfileUpdateFromAnswers(answers));
  }

  const highCount = matches.filter((m) => m.detail.grade === "HIGH").length;
  const checkRequiredCount = matches.filter((m) => m.detail.grade === "CHECK_REQUIRED").length;

  await activityEventLogger.log({
    userId: session.userId,
    anonymousId: session.userId ? undefined : session.anonymousId,
    eventType: "support_search_completed",
    entityType: "assessment",
    entityId: sessionId,
    metadata: { sessionId, highCount, checkRequiredCount, totalMatched: matches.length },
  });

  return {
    session: updated ?? { ...session, status: "completed" },
    matches,
    highCount,
    checkRequiredCount,
  };
}

/** 비회원 상태로 진행한 지원금 진단 세션/매칭결과를 회원가입 시 회원 계정으로 병합한다. */
export async function linkAnonymousSupportAssessmentToUser(anonymousId: string, userId: string): Promise<void> {
  await getSupportAssessmentSessionRepository().linkAnonymousToUser(anonymousId, userId);
  await getMatchResultRepository().linkAnonymousToUser(anonymousId, userId);
}
