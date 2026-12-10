"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createEmptyAnswerValue, isAnswerValueFilled, type AnswerValue } from "@/features/assessment/question-renderer";
import type { RawAnswerInput } from "@/features/assessment-engine/answer-normalizer";
import type { AssessmentQuestion } from "@/types";
import { completeAiAssessmentAction, generateAiFollowupsAction, type AiAssessmentSetup } from "./ai-assessment-actions";
import { isAiConsentRequired } from "@/lib/ai/ai-consent";
import { useAiConsent } from "@/features/ai-consent/ai-consent-dialog";

/*
  직업진단 진행(고정 5문항 → 답에 맞춘 후속 문항 → 마무리 2문항 → 결과)의 상태와 동작.
  웹 화면(ai-assessment-flow.tsx)과 앱 화면(features/app-ui/app-assessment-flow.tsx)이 같이 쓴다 — 겉모양만 다르고
  문항 · 맞춤 질문 만들기 · 결과 저장은 한 곳에서 한다(12/9 10차에 웹 화면 안에서 떼어 냄, 동작은 그대로).
*/

function toRaw(question: AssessmentQuestion, value: AnswerValue): RawAnswerInput {
  switch (value.type) {
    case "SINGLE":
      return { questionId: question.id, optionId: value.optionId };
    case "MULTI":
      return {
        questionId: question.id,
        optionIds: value.optionIds,
        rawValue: value.customTexts && value.customTexts.length > 0 ? { custom: value.customTexts } : undefined,
      };
    case "REGION":
      return { questionId: question.id, rawValue: { sido: value.sido } };
    case "SALARY_RANGE":
      return { questionId: question.id, rawValue: { min: value.min, max: value.max } };
    default:
      return { questionId: question.id, rawValue: (value as { value?: unknown }).value };
  }
}

export type AiAssessmentPhase = "fixed" | "generating" | "followup" | "submitting";

/**
 * initialAnswers: 미리 골라 둘 답(앱 시작 화면 "지금까지 해 온 일" 빠른 고르기). 웹은 넘기지 않는다
 * ui: 외부 AI 전송 동의 창 모양(웹 모달 · 앱 바텀시트). 화면은 돌려주는 consentDialog 를 그려 둔다.
 */
export function useAiAssessment(
  setup: AiAssessmentSetup,
  initialAnswers?: Record<string, AnswerValue>,
  ui: "web" | "app" = "web",
  /** 기다리는 화면이 끝났을 때 100% 를 보여 주고 넘어가기까지 기다릴 시간(앱 1초). 0 이면 바로 넘어간다(웹) */
  holdOnDoneMs = 0,
) {
  const router = useRouter();
  const consent = useAiConsent(ui);
  const [phase, setPhase] = useState<AiAssessmentPhase>("fixed");
  const [followups, setFollowups] = useState<AssessmentQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => initialAnswers ?? {});
  const [error, setError] = useState<string | null>(null);
  // 응답이 와서 기다리는 화면을 100% 로 채워 보여 주는 중(holdOnDoneMs 동안)
  const [finishing, setFinishing] = useState(false);
  const holdDone = async () => {
    if (holdOnDoneMs <= 0) return;
    setFinishing(true);
    await new Promise((r) => setTimeout(r, holdOnDoneMs));
  };
  // 마지막으로 맞춤 질문을 만든 고정 답(같으면 다시 만들지 않는다) · 결과 두 번 보내기 막기.
  const generatedFor = useRef<string | null>(null);
  const submitting = useRef(false);
  // 평균 소요 시간 통계용: 첫 화면을 띄운 시각.
  const [startedAt] = useState(() => Date.now());

  const questions = phase === "fixed" || phase === "generating" ? setup.fixedQuestions : followups;
  const question = questions[index];
  const total = setup.fixedQuestions.length + (followups.length || setup.followupCount);
  const step = (phase === "fixed" || phase === "generating" ? 0 : setup.fixedQuestions.length) + index + 1;
  const value = question ? (answers[question.id] ?? createEmptyAnswerValue(question)) : undefined;
  // 세 단계: 기본 정보(고정) · 맞춤 질문 · 마무리(필수 2문항, section "required").
  const isClosing = question?.section === "required";
  const firstClosingId = followups.find((q) => q.section === "required")?.id;
  const stage = phase === "fixed" || phase === "generating" ? 0 : isClosing ? 2 : 1;
  /** 지금 문항이 이 단계(고정 · 맞춤)의 마지막인지 — 단추 글("다음" / "결과 보기")을 가른다 */
  const isLastInPhase = index === questions.length - 1;

  const rawOf = (list: AssessmentQuestion[]) =>
    list.filter((q) => answers[q.id] && isAnswerValueFilled(answers[q.id])).map((q) => toRaw(q, answers[q.id]));

  function setAnswer(questionId: string, v: AnswerValue) {
    setAnswers((a) => ({ ...a, [questionId]: v }));
  }

  async function next() {
    setError(null);
    if (index < questions.length - 1) {
      setIndex(index + 1);
      return;
    }
    if (phase === "fixed") {
      const fixedRaw = rawOf(setup.fixedQuestions);
      const key = JSON.stringify(fixedRaw);
      // 고정 답이 그대로면 이미 받은 맞춤 질문(과 답)을 다시 쓴다 — 다시 만들면 시간 · 비용이 들고 질문이 바뀐다.
      if (generatedFor.current === key && followups.length > 0) {
        setIndex(0);
        setPhase("followup");
        return;
      }
      setPhase("generating");
      try {
        let res = await generateAiFollowupsAction(fixedRaw);
        if (isAiConsentRequired(res)) {
          // 맞춤 질문은 답을 외부 AI 로 보낸다 — 처음이면 동의를 묻는다(기다리는 화면 대신 지금 문항 위에 창을 띄운다).
          // 취소하면 AI 없이 기본 질문으로 이어 간다(진단은 그대로 할 수 있다).
          setPhase("fixed");
          const agreed = await consent.ask();
          setPhase("generating");
          res = await generateAiFollowupsAction(fixedRaw, { skipAi: !agreed });
          if (isAiConsentRequired(res)) res = await generateAiFollowupsAction(fixedRaw, { skipAi: true });
        }
        if (isAiConsentRequired(res)) {
          // skipAi 로 다시 불러 여기 오지 않는다(타입 좁히기)
          setPhase("fixed");
          return;
        }
        if ("error" in res) {
          setError(res.error);
          setPhase("fixed");
          return;
        }
        // 새 질문은 id 가 예전과 같아도(ai-q1…) 다른 질문이라, 예전 맞춤 질문 답은 지운다.
        setAnswers((a) => Object.fromEntries(Object.entries(a).filter(([id]) => !followups.some((q) => q.id === id))));
        await holdDone();
        generatedFor.current = key;
        setFollowups(res.questions);
        setIndex(0);
        setFinishing(false);
        setPhase("followup");
      } catch {
        setError("맞춤 질문을 만들지 못했어요. 다시 시도해 주세요.");
        setPhase("fixed");
      }
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setPhase("submitting");
    try {
      const res = await completeAiAssessmentAction({
        fixedAnswers: rawOf(setup.fixedQuestions),
        followupQuestions: followups,
        followupAnswers: rawOf(followups),
        startedAt,
      });
      if ("error" in res) {
        submitting.current = false;
        setError(res.error);
        setPhase("followup");
        return;
      }
      router.prefetch(`/assessment/result/${res.sessionId}`);
      await holdDone();
      // finishing 은 끄지 않는다 — 결과 화면으로 옮겨 갈 때까지 100% 화면을 그대로 둔다
      router.push(`/assessment/result/${res.sessionId}`);
    } catch (err) {
      console.error("[assessment] 결과 만들기 실패", err);
      submitting.current = false;
      setFinishing(false);
      setError("결과를 만들지 못했어요. 다시 시도해 주세요.");
      setPhase("followup");
    }
  }

  function back() {
    setError(null);
    if (index > 0) setIndex(index - 1);
    else if (phase === "followup") {
      setPhase("fixed");
      setIndex(setup.fixedQuestions.length - 1);
    }
  }

  return {
    phase,
    followups,
    index,
    questions,
    question,
    value,
    total,
    step,
    stage,
    isClosing,
    firstClosingId,
    isLastInPhase,
    error,
    setAnswer,
    next,
    back,
    /** 외부 AI 전송 동의 창(필요할 때만 그려진다) */
    consentDialog: consent.dialog,
    finishing,
  };
}
