"use server";

import { getActiveDefaultAssessment, loadAssessment } from "@/features/assessment-engine/question-loader";
import { loadOccupationContext } from "@/features/assessment-engine/assessment-service";
import { normalizeAnswer, type RawAnswerInput } from "@/features/assessment-engine/answer-normalizer";
import { getSelectedOption, getSelectedOptions } from "@/features/assessment-engine/answer-lookup";
import { buildAssessmentResult } from "@/features/assessment-engine/result-builder";
import { activityEventLogger } from "@/lib/activity/event-logger";
import { getCurrentUser } from "@/lib/auth/session";
import { getAssessmentAnswerRepository, getAssessmentResultRepository, getAssessmentSessionRepository } from "@/lib/repositories";
import { REGION_LABELS } from "@/lib/labels";
import { AI_ENGINE_VERSION } from "@/lib/assessment/ai-test";
import { finalizeAssessmentResult } from "@/features/assessment-engine/assessment-service";
import { findCareerProfileByUserId } from "@/lib/repositories/career-profile-repository";
import type { AssessmentAnswerRecord, AssessmentQuestion } from "@/types";
import {
  AI_FOLLOWUP_COUNT,
  FIXED_ORDER_INDEXES,
  generateFollowupQuestions,
  isAiAvailable,
  toAssessmentQuestions,
  writeAiSummary,
  REQUIRED_START_QID,
  REQUIRED_TRAINING_QID,
  readRequiredClassification,
  requiredClassificationQuestions,
} from "./ai-assessment.server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import type { AiConsentRequired } from "@/lib/ai/ai-consent";
import { aiConsentGranted, checkAiConsent } from "@/features/ai-consent/ai-consent.server";

/*
  직업진단(2026-12-02 정식 전환) 서버 동작. 로그인한 사람만. 결과는 일반 진단과 같이 회원 프로필 · 추천 · 통계에 반영한다.
  업셀링 분류용 필수 2문항 답은 career_profiles 의 별도 칸(training_intent · start_timing_intent)에만 남긴다
  (회원이 직접 고른 프로필 값인 희망 시기 · 교육 의향은 덮어쓰지 않는다).
*/


export interface AiAssessmentSetup {
  /** 이번에 끝까지 하면 받을 직업진단 포인트(이미 받았거나 규칙이 꺼져 있으면 0). */
  assessmentPoints: number;
  assessmentId: string;
  fixedQuestions: AssessmentQuestion[];
  aiAvailable: boolean;
  followupCount: number;
}

/** 로그인한 회원만(맞춤 질문 비용 · 결과 저장). 2026-12-02 정식 전환으로 숨은 링크 제한은 뺐다. */
async function requireLogin() {
  const user = await getCurrentUser();
  if (!user) throw new Error("로그인이 필요합니다.");
  return user;
}

/**
 * 회원에게 보일 오류는 던지지 않고 값으로 돌려준다 — 운영 빌드는 서버 액션이 던진 오류 글을 영어 일반 문구로 바꾼다.
 */
const LOGIN_LOST = "로그인이 풀렸어요. 다시 로그인한 뒤 진단해 주세요.";
const DAILY_LIMIT = "오늘은 진단을 더 할 수 없어요. 내일 다시 해 주세요.";

const AI_FOLLOWUPS_PER_DAY = 5;
/** 하루 완료 한도: 넘으면 결과를 만들지 않는다(반복 호출로 결과 · 매칭 기록 · AI 요약 비용이 쌓이지 않게). */
const COMPLETIONS_PER_DAY = 10;
/** AI 결과 요약은 하루 5번까지만. 넘으면 기본 요약을 쓴다. */
const AI_SUMMARIES_PER_DAY = 5;

/** 최근 24시간 이 회원의 활동 기록 수(조회 실패면 0 — 진단을 막지 않는다). occurred_at 에 인덱스가 있다. */
async function countRecent(userId: string, eventType: string): Promise<number> {
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) return 0;
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count, error } = await admin
      .from("activity_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("event_type", eventType)
      .gte("occurred_at", since);
    return error ? 0 : (count ?? 0);
  } catch {
    return 0;
  }
}

/**
 * AI 를 부르기 전에 먼저 기록을 남겨 자리를 잡고, 남긴 뒤의 수로 한도를 본다.
 * (생성이 끝난 뒤 남기면 동시에 여러 요청이 모두 "0회"로 보고 통과한다.)
 */
async function reserveAiCall(userId: string, eventType: string, limit: number): Promise<boolean> {
  try {
    await activityEventLogger.log({ userId, eventType: eventType as never, entityType: "assessment", metadata: {} });
  } catch {
    return true;
  }
  return (await countRecent(userId, eventType)) <= limit;
}

/** 직업진단 포인트를 아직 안 받았으면 규칙 금액, 받았으면 0(진단 첫 화면 안내용). */
async function pendingAssessmentPoints(userId: string): Promise<number> {
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) return 0;
    const [rule, got] = await Promise.all([
      admin.from("point_rules").select("amount, enabled").eq("reason", "assessment").maybeSingle(),
      admin.from("point_ledger").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("reason", "assessment"),
    ]);
    const r = rule.data as { amount?: number; enabled?: boolean } | null;
    if (!r?.enabled || (got.count ?? 0) > 0) return 0;
    return Number(r.amount ?? 0);
  } catch {
    return 0;
  }
}

async function loadActive() {
  const assessment = await getActiveDefaultAssessment();
  if (!assessment) throw new Error("활성화된 검사를 찾을 수 없습니다.");
  const loaded = await loadAssessment(assessment.id);
  if (!loaded) throw new Error("검사 정보를 불러올 수 없습니다.");
  return loaded;
}

function fixedQuestionsOf(ordered: AssessmentQuestion[]): AssessmentQuestion[] {
  return FIXED_ORDER_INDEXES.map((i) => ordered.find((q) => q.orderIndex === i)).filter(
    (q): q is AssessmentQuestion => Boolean(q),
  );
}

/** 답이 안 됐을 때 쓸 기존 문항(성향 · 조건 · 준비도, order 12~27 의 객관식 · 척도). */
function allFallbackQuestions(ordered: AssessmentQuestion[]): AssessmentQuestion[] {
  return ordered.filter((q) => q.orderIndex >= 12 && (q.answerType === "SINGLE" || q.answerType === "SCALE"));
}

function fallbackQuestions(ordered: AssessmentQuestion[]): AssessmentQuestion[] {
  return allFallbackQuestions(ordered).slice(0, AI_FOLLOWUP_COUNT);
}

function toRecords(questions: AssessmentQuestion[], raws: RawAnswerInput[], sessionId: string): AssessmentAnswerRecord[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const now = new Date().toISOString();
  return raws
    .filter((r) => byId.has(r.questionId))
    .map((r, i) => ({ id: `ai-ans-${i}`, answeredAt: now, ...normalizeAnswer(byId.get(r.questionId)!, r, sessionId) }));
}

/** AI 에게 넘길 답 요약(사람이 읽는 글). */
function describeAnswers(questions: AssessmentQuestion[], records: AssessmentAnswerRecord[]): string {
  const byQ = new Map(records.map((r) => [r.questionId, r]));
  return questions
    .map((q) => {
      const a = byQ.get(q.id);
      if (!a) return null;
      let text: string;
      if (q.answerType === "SINGLE") text = getSelectedOption(q, a)?.optionText ?? "-";
      else if (q.answerType === "MULTI" || q.answerType === "QUALIFICATION_MULTI") {
        const custom = ((a.rawValue as { custom?: string[] } | undefined)?.custom ?? []).join(", ");
        text = [getSelectedOptions(q, a).map((o) => o.optionText).join(", "), custom].filter(Boolean).join(", ") || "없음";
      } else if (q.answerType === "REGION") {
        const sido = (a.rawValue as { sido?: string } | undefined)?.sido;
        text = (sido && REGION_LABELS[sido as keyof typeof REGION_LABELS]) || sido || "-";
      } else text = String(a.rawValue ?? "-");
      // 직접 적은 자격 이름 등에 태그 모양 글자가 섞여 AI 지시처럼 읽히지 않게 꺾쇠를 뺀다.
      return `- ${q.questionText} → ${text.replace(/[<>]/g, "")}`;
    })
    .filter(Boolean)
    .join("\n");
}

export async function getAiAssessmentSetupAction(): Promise<AiAssessmentSetup> {
  const user = await requireLogin();
  const [loaded, assessmentPoints] = await Promise.all([
    loadActive(),
    // 포인트 안내(웹 · 앱 공통, 꺼 두면 0).
    pointsVisible().then((show) => (show ? pendingAssessmentPoints(user.id) : 0)),
  ]);
  void activityEventLogger
    .log({ userId: user.id, eventType: "assessment_ai_started", entityType: "assessment", entityId: loaded.assessment.id })
    .catch(() => {});
  return {
    assessmentId: loaded.assessment.id,
    fixedQuestions: fixedQuestionsOf(loaded.orderedQuestions),
    aiAvailable: isAiAvailable(),
    // AI 후속 문항 + 업셀링 분류 필수 2문항(교육 의향 · 취업 시기).
    followupCount: AI_FOLLOWUP_COUNT + 2,
    assessmentPoints,
  };
}

/**
 * 고정 5문항 답 → 후속 문항. AI 가 안 되면 기존 문항으로 대신한다.
 * 답을 외부 AI(Anthropic Claude, 미국)로 보내기 전에 동의를 확인한다 — 없으면 보내지 않고 AI_CONSENT_REQUIRED 를 돌려준다.
 * 회원이 동의 창에서 취소하면 화면이 skipAi 로 다시 불러, AI 없이 기본 질문으로 이어 간다.
 */
export async function generateAiFollowupsAction(
  fixedAnswers: RawAnswerInput[],
  options?: { skipAi?: boolean },
): Promise<{ questions: AssessmentQuestion[]; source: "ai" | "fallback" | "mixed" } | { error: string } | AiConsentRequired> {
  const user = await getCurrentUser();
  if (!user) return { error: LOGIN_LOST };
  const wantAi = options?.skipAi !== true && isAiAvailable();
  if (wantAi) {
    const gate = await checkAiConsent(user.id);
    if (gate) return gate;
  }
  const loaded = await loadActive();
  const fixed = fixedQuestionsOf(loaded.orderedQuestions);
  const records = toRecords(fixed, fixedAnswers, "preview");
  const started = Date.now();

  let questions: AssessmentQuestion[] = [];
  let source: "ai" | "fallback" | "mixed" = "ai";
  // 정식 전환 뒤 모든 회원이 쓰므로 맞춤 질문(AI 비용)은 회원당 하루 횟수를 제한한다. 넘으면 기본 질문으로 진행.
  if (wantAi && (await reserveAiCall(user.id, "assessment_ai_followups_requested", AI_FOLLOWUPS_PER_DAY))) {
    try {
      questions = await generateFollowupQuestions({
        answersSummary: describeAnswers(fixed, records),
        assessmentId: loaded.assessment.id,
        startOrder: 100,
      });
    } catch (error) {
      console.error("[ai-assessment] 후속 문항 생성 실패:", error instanceof Error ? error.message : error);
    }
  }
  if (questions.length < Math.ceil(AI_FOLLOWUP_COUNT / 2)) {
    // 절반도 못 만들면 기존 문항으로 대신한다(진단이 끊기지 않게).
    questions = fallbackQuestions(loaded.orderedQuestions);
    source = "fallback";
  } else if (questions.length < AI_FOLLOWUP_COUNT) {
    // 조금 모자라면 AI 가 덜 다룬 성향의 기존 문항으로 채운다.
    const covered = new Set(questions.flatMap((q) => q.options?.flatMap((o) => Object.keys(o.scoreMap ?? {})) ?? []));
    // 먼저 거르고 나서 자른다(앞에서 자르면 채울 문항이 모자랄 수 있다).
    const fill = allFallbackQuestions(loaded.orderedQuestions).filter(
      (q) => !q.scoringDimension || !covered.has(q.scoringDimension),
    );
    source = "mixed";
    questions = [...questions, ...fill].slice(0, AI_FOLLOWUP_COUNT);
  }
  questions = questions.slice(0, AI_FOLLOWUP_COUNT);
  // 업셀링 분류용 필수 2문항은 AI 가 무엇을 만들든 모두에게 마지막에 똑같이 묻는다.
  questions = [...questions, ...requiredClassificationQuestions(loaded.assessment.id, 100 + AI_FOLLOWUP_COUNT)];

  void activityEventLogger
    .log({
      userId: user.id,
      eventType: "assessment_ai_followups_generated",
      entityType: "assessment",
      entityId: loaded.assessment.id,
      metadata: { source, ms: Date.now() - started, questions: questions.map((q) => q.questionText) },
    })
    .catch(() => {});
  return { questions, source };
}

/**
 * 완료: 고정 + 후속 문항 · 답을 기존 채점 · 매칭에 넣고 결과를 저장한 뒤 sessionId 를 돌려준다.
 * 후속 문항은 브라우저가 돌려보낸 것이라, AI 문항이면 서버에서 다시 검사(점수 이름 · 범위)하고,
 * 기존 문항(fallback)이면 DB 의 원본으로 바꿔 쓴다.
 */
export async function completeAiAssessmentAction(input: {
  fixedAnswers: RawAnswerInput[];
  followupQuestions: AssessmentQuestion[];
  followupAnswers: RawAnswerInput[];
  /** 화면이 첫 문항을 띄운 시각(ms). 관리자 통계의 평균 소요 시간용 — 2시간 안의 과거 값만 믿는다. */
  startedAt?: number;
}): Promise<{ sessionId: string } | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: LOGIN_LOST };
  if ((await countRecent(user.id, "assessment_ai_completed")) >= COMPLETIONS_PER_DAY) {
    return { error: DAILY_LIMIT };
  }
  const loaded = await loadActive();
  const fixed = fixedQuestionsOf(loaded.orderedQuestions);

  const REQUIRED_IDS = new Set([REQUIRED_TRAINING_QID, REQUIRED_START_QID]);
  const followups: AssessmentQuestion[] = input.followupQuestions
    .filter((q) => !REQUIRED_IDS.has(q.id))
    .slice(0, AI_FOLLOWUP_COUNT)
    .map((q, i) => {
      const original = loaded.questionsById.get(q.id);
      if (original) return original;
      const [clean] = toAssessmentQuestions(
        [
          {
            questionText: q.questionText,
            description: q.description ?? "",
            options: (q.options ?? []).map((o) => ({
              text: o.optionText,
              scores: Object.entries(o.scoreMap ?? {}).map(([dimension, value]) => ({ dimension, value: Number(value) })),
            })),
          },
        ],
        loaded.assessment.id,
        100 + i,
      );
      // 브라우저가 보낸 id 를 유지해야 답과 맞는다.
      return clean
        ? {
            ...clean,
            id: q.id,
            options: clean.options?.map((o, oi) => ({ ...o, id: q.options?.[oi]?.id ?? o.id, questionId: q.id })),
          }
        : null;
    })
    .filter((q): q is AssessmentQuestion => Boolean(q));
  // 필수 2문항은 브라우저가 보낸 것을 믿지 않고 서버 원본을 쓴다(답한 경우에만).
  const answeredIds = new Set(input.followupAnswers.map((a) => a.questionId));
  for (const req of requiredClassificationQuestions(loaded.assessment.id, 100 + AI_FOLLOWUP_COUNT)) {
    if (answeredIds.has(req.id)) followups.push(req);
  }

  const sessionRepo = getAssessmentSessionRepository();
  const session = await sessionRepo.create({
    assessmentId: loaded.assessment.id,
    userId: user.id,
    totalSteps: fixed.length + followups.length,
    currentSection: "ai",
  });

  // 통계의 평균 소요 시간이 0분으로 내려앉지 않게, 화면이 시작한 시각을 세션 시작으로 쓴다.
  const startedAt = Number(input.startedAt);
  if (Number.isFinite(startedAt) && startedAt < Date.now() && Date.now() - startedAt < 2 * 3_600_000) {
    await createAdminSupabaseClient()
      ?.from("assessment_sessions")
      .update({ started_at: new Date(startedAt).toISOString() })
      .eq("id", session.id);
  }

  const allQuestions = [...fixed, ...followups];
  const answers = toRecords(allQuestions, [...input.fixedAnswers, ...input.followupAnswers], session.id);
  // 문항별 응답 분포(관리자)가 계속 쌓이게, DB 에 있는 문항(고정 5문항 · 기본 대체 문항)의 답은 저장한다.
  const answerRepo = getAssessmentAnswerRepository();
  await Promise.all(
    answers
      .filter((a) => loaded.questionsById.has(a.questionId))
      .map((a) =>
        answerRepo
          .upsert({ sessionId: a.sessionId, questionId: a.questionId, optionId: a.optionId, optionIds: a.optionIds, rawValue: a.rawValue })
          .catch(() => null),
      ),
  );
  const { occupations, rulesByOccupation, contents } = await loadOccupationContext();

  const existingProfile = await findCareerProfileByUserId(user.id).catch(() => null);
  const built = buildAssessmentResult({
    sessionId: session.id,
    assessmentId: loaded.assessment.id,
    userId: user.id,
    questions: allQuestions,
    answers,
    occupations,
    rulesByOccupation,
    contents,
    existingProfile: existingProfile ?? undefined,
  });

  // 결과 요약도 답을 외부 AI 로 보낸다. 동의가 없으면(취소했거나 그사이 철회) 묻지 않고 기본 요약으로 — 결과는 꼭 만든다.
  const aiSummary =
    isAiAvailable() &&
    // 동의를 못 읽으면(일시 오류) 보내지 않는 쪽으로(aiConsentGranted 가 false).
    (await aiConsentGranted(user.id)) &&
    (await reserveAiCall(user.id, "assessment_ai_summary_requested", AI_SUMMARIES_PER_DAY))
    ? await writeAiSummary({ answersSummary: describeAnswers(allQuestions, answers), recommendations: built.recommendations })
    : null;

  const result = await getAssessmentResultRepository().create({
    ...built,
    summary: aiSummary ?? built.summary,
    engineVersion: AI_ENGINE_VERSION,
  });
  // 2026-12-02 정식 전환: 일반 진단과 똑같이 "완료"로 두고, 관심 직업 · 매칭 · 프로필 · 자격 · 리드 점수 · 포인트까지 반영한다.
  await sessionRepo.update(session.id, { status: "completed", completedAt: result.completedAt });
  // 결과는 이미 저장됐다. 후처리 하나가 실패해도 결과 화면으로 보낸다(다시 누르면 결과가 두 벌 생기지 않게).
  try {
    await finalizeAssessmentResult(
      { id: session.id, userId: user.id, anonymousId: undefined, assessmentId: loaded.assessment.id },
      result,
    );
  } catch (error) {
    console.error("[ai-assessment] 결과 후처리 실패", error instanceof Error ? error.message : error);
  }
  // 예전 28문항 진단을 하다 말았으면 그만둔 것으로 닫는다(진행 중으로 계속 남지 않게).
  await createAdminSupabaseClient()
    ?.from("assessment_sessions")
    .update({ status: "abandoned", updated_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .in("status", ["started", "in_progress"])
    .neq("id", session.id);
  // 업셀링 분류: 교육 의향 · 취업 시기를 프로필에 남긴다(관리자 > 업셀링 분류가 읽는다).
  await saveRequiredClassification(user.id, input.followupAnswers).catch(() => undefined);

  void activityEventLogger
    .log({
      userId: user.id,
      sessionId: session.id,
      eventType: "assessment_ai_completed",
      entityType: "assessment",
      entityId: loaded.assessment.id,
      metadata: {
        sessionId: session.id,
        resultId: result.id,
        topOccupationId: result.recommendations[0]?.occupationId,
        topScore: result.recommendations[0]?.totalScore,
        followupSource: followups.filter((q) => q.section !== "required").every((q) => q.section === "ai")
          ? "ai"
          : followups.some((q) => q.section === "ai")
            ? "mixed"
            : "fallback",
        answers: describeAnswers(allQuestions, answers),
      },
    })
    .catch(() => {});

  return { sessionId: session.id };
}

/** 필수 2문항 답 → career_profiles 의 분류 전용 칸. 회원이 고른 프로필 값은 건드리지 않는다. 실패해도 진단은 끝낸다. */
async function saveRequiredClassification(userId: string, answers: RawAnswerInput[]): Promise<void> {
  try {
    const { training, startTiming } = readRequiredClassification(answers);
    if (!training && !startTiming) return;
    const admin = createAdminSupabaseClient();
    if (!admin) return;
    const patch: Record<string, unknown> = { user_id: userId, updated_at: new Date().toISOString() };
    if (training) patch.training_intent = training;
    if (startTiming) patch.start_timing_intent = startTiming;
    const { error } = await admin.from("career_profiles").upsert(patch, { onConflict: "user_id" });
    if (error) console.error("[ai-assessment] 분류 저장 실패", error.message);
  } catch (error) {
    console.error("[ai-assessment] 분류 저장 실패", error);
  }
}
