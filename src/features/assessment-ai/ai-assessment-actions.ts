"use server";

import { getActiveDefaultAssessment, loadAssessment } from "@/features/assessment-engine/question-loader";
import { loadOccupationContext } from "@/features/assessment-engine/assessment-service";
import { normalizeAnswer, type RawAnswerInput } from "@/features/assessment-engine/answer-normalizer";
import { getSelectedOption, getSelectedOptions } from "@/features/assessment-engine/answer-lookup";
import { buildAssessmentResult } from "@/features/assessment-engine/result-builder";
import { activityEventLogger } from "@/lib/activity/event-logger";
import { getCurrentUser } from "@/lib/auth/session";
import { getAssessmentResultRepository, getAssessmentSessionRepository } from "@/lib/repositories";
import { REGION_LABELS } from "@/lib/labels";
import { AI_TEST_ENGINE_VERSION } from "@/lib/assessment/ai-test";
import { hasPreviewAccess } from "./preview-access";
import type { AssessmentAnswerRecord, AssessmentQuestion, AssessmentSession } from "@/types";
import {
  AI_FOLLOWUP_COUNT,
  FIXED_ORDER_INDEXES,
  generateFollowupQuestions,
  isAiAvailable,
  toAssessmentQuestions,
  writeAiSummary,
} from "./ai-assessment.server";

/*
  AI 맞춤 직업진단(내부 테스트) 서버 동작. 로그인한 사람만. 회원 프로필 · 추천 · 알림에는 반영하지 않는다(테스트라서).
*/


export interface AiAssessmentSetup {
  assessmentId: string;
  fixedQuestions: AssessmentQuestion[];
  aiAvailable: boolean;
  followupCount: number;
}

/** 내부 테스트라 관리자 또는 숨은 링크로 들어온 사람만(AI 비용 · 결과 저장). */
async function requireLogin() {
  const user = await getCurrentUser();
  if (!user) throw new Error("로그인이 필요합니다.");
  if (!(await hasPreviewAccess(user.role))) throw new Error("시험 중인 기능입니다.");
  return user;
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
  const loaded = await loadActive();
  void activityEventLogger
    .log({ userId: user.id, eventType: "assessment_ai_started", entityType: "assessment", entityId: loaded.assessment.id })
    .catch(() => {});
  return {
    assessmentId: loaded.assessment.id,
    fixedQuestions: fixedQuestionsOf(loaded.orderedQuestions),
    aiAvailable: isAiAvailable(),
    followupCount: AI_FOLLOWUP_COUNT,
  };
}

/** 고정 5문항 답 → 후속 문항. AI 가 안 되면 기존 문항으로 대신한다. */
export async function generateAiFollowupsAction(
  fixedAnswers: RawAnswerInput[],
): Promise<{ questions: AssessmentQuestion[]; source: "ai" | "fallback" | "mixed" }> {
  const user = await requireLogin();
  const loaded = await loadActive();
  const fixed = fixedQuestionsOf(loaded.orderedQuestions);
  const records = toRecords(fixed, fixedAnswers, "preview");
  const started = Date.now();

  let questions: AssessmentQuestion[] = [];
  let source: "ai" | "fallback" | "mixed" = "ai";
  if (isAiAvailable()) {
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
}): Promise<{ sessionId: string }> {
  const user = await requireLogin();
  const loaded = await loadActive();
  const fixed = fixedQuestionsOf(loaded.orderedQuestions);

  const followups: AssessmentQuestion[] = input.followupQuestions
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

  const sessionRepo = getAssessmentSessionRepository();
  const session = await sessionRepo.create({
    assessmentId: loaded.assessment.id,
    userId: user.id,
    totalSteps: fixed.length + followups.length,
    currentSection: "ai",
  });

  const allQuestions = [...fixed, ...followups];
  const answers = toRecords(allQuestions, [...input.fixedAnswers, ...input.followupAnswers], session.id);
  const { occupations, rulesByOccupation, contents } = await loadOccupationContext();

  const built = buildAssessmentResult({
    sessionId: session.id,
    assessmentId: loaded.assessment.id,
    userId: user.id,
    questions: allQuestions,
    answers,
    occupations,
    rulesByOccupation,
    contents,
  });

  const aiSummary = isAiAvailable()
    ? await writeAiSummary({ answersSummary: describeAnswers(allQuestions, answers), recommendations: built.recommendations })
    : null;

  const result = await getAssessmentResultRepository().create({
    ...built,
    summary: aiSummary ?? built.summary,
    engineVersion: AI_TEST_ENGINE_VERSION,
  });
  // "completed" 가 아니라 따로 둔다 — 완료 세션 수 · 평균 시간 · 홈 진행 현황 같은 일반 진단 집계에 섞이지 않게.
  await sessionRepo.update(session.id, { status: "ai_test" as AssessmentSession["status"], completedAt: result.completedAt });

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
        followupSource: followups.every((q) => q.section === "ai")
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
