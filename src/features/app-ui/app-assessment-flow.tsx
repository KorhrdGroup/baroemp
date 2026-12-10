"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Coins, X } from "lucide-react";
import { POINT_NAME } from "@/lib/points/labels";
import { isAnswerValueFilled, type AnswerValue } from "@/features/assessment/question-renderer";
import type { AiAssessmentSetup } from "@/features/assessment-ai/ai-assessment-actions";
import { useAiAssessment } from "@/features/assessment-ai/use-ai-assessment";
import { ASSESS_STAGES, assessStageView } from "@/lib/app-shell/assess-view";
import { AppQuestionInput, scaleEnds } from "./app-assessment-parts";
import { AppAssessmentWaiting } from "./app-assessment-waiting";

/*
  앱 직업진단 질문 화면(확정안 assessment.tsx Quiz, 12/9 10차 7dbd86c). (site)/assessment/ai/page.tsx 가 앱 요청일 때만 그린다. 웹 화면은 그대로.
  - 머리(위로 밀어도 남음): ← 이전 · 가운데 지금 단계 이름 · × 닫기, 아래 단계마다 한 칸씩 파란 진행 막대(칸 안에서 찬다)
  - 본문: "n/m"(이 단계 안) · 큰 질문 · 답 칸(고른 칸 연한 파랑 + 파란 테두리, 점수 질문은 양 끝 뜻 크게 — app-assessment-parts)
  - 아래 붙은 "다음" → 마지막은 "결과 확인하기"
  진행 · 맞춤 질문 만들기 · 결과 저장은 웹과 같은 훅(use-ai-assessment)이라 문항 수 · 점수 · 저장이 같다.
  확정안은 12문항 네 묶음이지만 운영은 고정 5 + 맞춤 질문 + 마무리 2, 세 단계라 막대도 세 칸이다.
  기다리는 화면(맞춤 질문 만들기 · 결과 정리)은 확정안 찾는 중 화면(오리 · 둘레 그림 · 말풍선 · 파란 진행 막대 %) — app-assessment-waiting.
*/

export function AppAssessmentFlow({ setup, prefill }: { setup: AiAssessmentSetup; prefill?: { questionId: string; optionId: string } | null }) {
  const router = useRouter();
  const initialAnswers = useMemo<Record<string, AnswerValue> | undefined>(
    () => (prefill ? { [prefill.questionId]: { type: "SINGLE", optionId: prefill.optionId } } : undefined),
    [prefill],
  );
  const { phase, followups, index, question, value, isClosing, firstClosingId, isLastInPhase, error, setAnswer, next, back, consentDialog, finishing } = useAiAssessment(
    setup,
    initialAnswers,
    "app",
    1000, // 끝나면 100% 를 1초 보여 주고 넘어간다
  );
  const inFollowup = phase === "followup" || phase === "submitting";
  const view = assessStageView({ fixedCount: setup.fixedQuestions.length, followups, followupCount: setup.followupCount, inFollowup, index });
  const canBack = index > 0 || phase === "followup";
  const exit = () => (window.history.length > 1 ? router.back() : router.push("/assessment"));

  if (phase === "generating") {
    return (
      <AppAssessmentWaiting
        title="다음 질문을 준비하고 있어요"
        steps={["답하신 내용을 확인하고 있어요", "경험에 맞는 질문을 고르고 있어요", "질문을 정리하고 있어요"]}
        say={["답을 살펴보고 있어요", "딱 맞는 질문을 고르는 중이에요", "거의 다 됐어요"]}
        expectSeconds={18}
        done={finishing}
        doneSay="질문이 준비됐어요!"
      />
    );
  }
  if (phase === "submitting") {
    return (
      <AppAssessmentWaiting
        title="맞는 직업을 찾고 있어요"
        steps={["답하신 경력을 정리하고 있어요", "AI가 성향에 맞는 직업을 고르고 있어요", "필요한 자격과 공고를 확인하고 있어요", "결과를 준비하고 있어요"]}
        say={["경력을 살펴보고 있어요", "성향에 맞는 직업을 고르는 중이에요", "자격과 공고를 확인하고 있어요", "거의 다 됐어요"]}
        expectSeconds={8}
        done={finishing}
        doneSay="다 찾았어요!"
      />
    );
  }

  if (!question || !value) return null;
  const ends = scaleEnds(question);
  const filled = isAnswerValueFilled(value);

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white" aria-label="직업진단">
      <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between px-2">
          <button type="button" aria-label={canBack ? "이전 질문" : "닫기"} onClick={() => (canBack ? back() : exit())} className="flex size-12 items-center justify-center text-slate-800">
            <ChevronLeft className="size-6" aria-hidden />
          </button>
          <p className="text-body-1 font-semibold text-slate-900">{ASSESS_STAGES[view.stage]}</p>
          <button type="button" aria-label="닫기" onClick={exit} className="flex size-12 items-center justify-center text-slate-800">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <ol aria-hidden className="flex gap-1 px-5 pb-1">
          {view.segments.map((s) => (
            <li key={s.label} className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
              <span className="ah-bar block h-full rounded-full bg-baro-blue" style={{ width: `${s.total ? (s.done / s.total) * 100 : 0}%` }} />
            </li>
          ))}
        </ol>
      </header>

      <div key={`${phase}-${index}`} className="ah-swap flex-1 px-5 pt-7 pb-6 [html[data-ah-big]_&]:pt-5">
        <p className="text-body-2 font-medium text-slate-600">
          {view.nth}/{view.inStage}
        </p>

        {/* 운영 진단의 안내(포인트 · 맞춤 질문 시작 · 마무리)는 그대로 둔다 */}
        {phase === "fixed" && index === 0 && setup.assessmentPoints > 0 && (
          <p className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-body-2 font-medium break-keep text-amber-800">
            <Coins className="size-5 shrink-0 text-amber-500" aria-hidden />
            끝까지 하면 {POINT_NAME} {setup.assessmentPoints.toLocaleString("ko-KR")}P를 드려요.
          </p>
        )}
        {phase === "followup" && index === 0 && (
          <p className="mt-3 rounded-xl bg-blue-50 px-4 py-3 text-body-2 font-medium break-keep text-baro-blue">기본 정보 끝! 이제 회원님 답변에 맞춘 질문이에요.</p>
        )}
        {isClosing && question.id === firstClosingId && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-body-2 font-medium text-emerald-700">마무리 질문 2개만 남았어요.</p>
        )}

        <h1 className="mt-2 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{question.questionText}</h1>
        {question.description && !ends && <p className="mt-2 text-body-2 break-keep text-slate-700">{question.description}</p>}

        <div className="mt-6">
          <AppQuestionInput question={question} value={value} onChange={(v) => setAnswer(question.id, v)} />
        </div>
      </div>

      <div className="sticky bottom-0 z-30 bg-white px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="mb-2 rounded-xl bg-red-50 px-4 py-3 text-center text-body-2 font-medium break-keep text-red-700">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={!filled && question.required}
          onClick={() => void next()}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {isLastInPhase && phase === "followup" ? "결과 확인하기" : "다음"}
        </button>
      </div>
      {consentDialog}
    </div>
  );
}
