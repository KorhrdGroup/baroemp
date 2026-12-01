"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import {
  QuestionRenderer,
  createEmptyAnswerValue,
  isAnswerValueFilled,
  type AnswerValue,
} from "@/features/assessment/question-renderer";
import type { RawAnswerInput } from "@/features/assessment-engine/answer-normalizer";
import type { AssessmentQuestion } from "@/types";
import { completeAiAssessmentAction, generateAiFollowupsAction, type AiAssessmentSetup } from "./ai-assessment-actions";

/*
  AI 맞춤 직업진단 화면(내부 테스트). 고정 5문항 → AI 가 만든 후속 문항 → 기존 결과 화면.
  문항 그리기는 기존 진단과 같은 QuestionRenderer 를 쓴다.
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

type Phase = "fixed" | "generating" | "followup" | "submitting";

export function AiAssessmentFlow({ setup }: { setup: AiAssessmentSetup }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("fixed");
  const [followups, setFollowups] = useState<AssessmentQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [error, setError] = useState<string | null>(null);
  // 마지막으로 맞춤 질문을 만든 고정 답(같으면 다시 만들지 않는다) · 결과 두 번 보내기 막기.
  const generatedFor = useRef<string | null>(null);
  const submitting = useRef(false);

  const questions = phase === "fixed" || phase === "generating" ? setup.fixedQuestions : followups;
  const question = questions[index];
  const total = setup.fixedQuestions.length + (followups.length || setup.followupCount);
  const step = (phase === "fixed" || phase === "generating" ? 0 : setup.fixedQuestions.length) + index + 1;
  const value = question ? (answers[question.id] ?? createEmptyAnswerValue(question)) : undefined;

  const rawOf = (list: AssessmentQuestion[]) =>
    list.filter((q) => answers[q.id] && isAnswerValueFilled(answers[q.id])).map((q) => toRaw(q, answers[q.id]));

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
        const res = await generateAiFollowupsAction(fixedRaw);
        // 새 질문은 id 가 예전과 같아도(ai-q1…) 다른 질문이라, 예전 맞춤 질문 답은 지운다.
        setAnswers((a) => Object.fromEntries(Object.entries(a).filter(([id]) => !followups.some((q) => q.id === id))));
        generatedFor.current = key;
        setFollowups(res.questions);
        setIndex(0);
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
      const { sessionId } = await completeAiAssessmentAction({
        fixedAnswers: rawOf(setup.fixedQuestions),
        followupQuestions: followups,
        followupAnswers: rawOf(followups),
      });
      router.push(`/assessment/result/${sessionId}`);
    } catch {
      submitting.current = false;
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

  if (phase === "generating" || phase === "submitting") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <Loader2 className="size-10 animate-spin text-baro-blue" />
        <p className="text-title-3 font-bold text-slate-900">
          {phase === "generating" ? "다음 질문을 준비하고 있어요" : "결과를 정리하고 있어요"}
        </p>
        <p className="text-body-2 text-slate-600">잠시만 기다려 주세요 ({phase === "generating" ? "15~20초쯤" : "몇 초"} 걸려요)</p>
      </div>
    );
  }

  if (!question || !value) return null;

  return (
    <div className="mx-auto max-w-xl px-4 pt-6 pb-32">
      <div className="mb-2 flex items-center justify-between text-body-3 font-semibold text-slate-500">
        {/* 회원에게는 일반 직업진단처럼 보이게 "AI" 표시는 하지 않는다. */}
        <span className="text-baro-blue">직업진단</span>
        <span>
          {step} / {total}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-baro-blue transition-all" style={{ width: `${Math.round((step / total) * 100)}%` }} />
      </div>

      {phase === "fixed" && index === 0 && !setup.aiAvailable && (
        <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-body-3 font-medium text-amber-700">
          AI 키(ANTHROPIC_API_KEY)가 없어 후속 질문은 기본 질문으로 나와요.
        </p>
      )}

      {phase === "followup" && index === 0 && (
        <p className="mt-5 rounded-xl bg-baro-blue-50 px-4 py-3 text-body-3 font-medium text-baro-blue-600">
          앞의 답변을 바탕으로 몇 가지만 더 여쭤볼게요.
        </p>
      )}

      <h1 className="mt-6 text-title-2 leading-snug font-bold break-keep text-slate-900">{question.questionText}</h1>
      {question.description && <p className="mt-2 text-body-2 text-slate-600">{question.description}</p>}

      <div className="mt-6">
        <QuestionRenderer question={question} value={value} onChange={(v) => setAnswers((a) => ({ ...a, [question.id]: v }))} />
      </div>

      {error && <p className="mt-4 text-body-3 font-medium text-red-600">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-100 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-xl gap-2">
          {(index > 0 || phase === "followup") && (
            <button type="button" onClick={back} className="h-13 rounded-xl border border-slate-200 px-5 text-body-1 font-semibold text-slate-700">
              이전
            </button>
          )}
          <button
            type="button"
            onClick={() => void next()}
            disabled={!isAnswerValueFilled(value) && question.required}
            className="h-13 flex-1 rounded-xl bg-baro-blue text-body-1 font-bold text-white disabled:bg-slate-300"
          >
            {index === questions.length - 1 ? (phase === "fixed" ? "다음" : "결과 보기") : "다음"}
          </button>
        </div>
      </div>
    </div>
  );
}
