"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ClipboardList, Coins } from "lucide-react";
import { POINT_NAME } from "@/lib/points/labels";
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
  직업진단 화면(웹 · 앱 공통). 고정 5문항 → 답에 맞춘 후속 문항 → 마무리 2문항 → 결과 화면.
  문항 그리기는 기존 진단과 같은 QuestionRenderer 를 쓴다.
  지루하지 않게: 위에 세 단계 표시(기본 정보 · 맞춤 질문 · 마무리) + 진행률 % · 남은 시간 · 응원 문구,
  질문을 만드는 15~20초와 결과를 만드는 몇 초는 단계가 하나씩 체크되는 화면으로 보여 준다.
*/

const SECONDS_PER_QUESTION = 10;

/** 진행률에 맞춘 응원 한 줄. */
function cheer(step: number, total: number): string {
  if (step === total) return "마지막 질문이에요!";
  const pct = step / total;
  if (pct < 0.2) return "천천히 편하게 골라 주세요";
  if (pct < 0.45) return "좋아요, 잘하고 계세요";
  if (pct < 0.6) return "벌써 절반 왔어요";
  if (pct < 0.85) return "거의 다 왔어요";
  return "조금만 더 힘내세요";
}

/** 기다리는 동안 단계가 하나씩 체크되고, 막대가 천천히 차는 화면. 실제 완료 전에는 95% 에서 멈춘다. */
function WaitingScreen({ title, steps, expectSeconds, tips }: { title: string; steps: string[]; expectSeconds: number; tips: string[] }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsed((Date.now() - started) / 1000), 250);
    return () => clearInterval(timer);
  }, []);
  // 처음엔 빠르게, 끝에 가까울수록 천천히(멈춘 것처럼 보이지 않게).
  const pct = Math.min(95, Math.round(95 * (1 - Math.exp(-elapsed / (expectSeconds / 2.2)))));
  const doneCount = Math.min(steps.length - 1, Math.floor((elapsed / expectSeconds) * steps.length));
  const tip = tips[Math.floor(elapsed / 5) % tips.length];

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-6">
      <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue-600">
        <ClipboardList className="size-8" aria-hidden />
      </span>
      <p className="mt-5 text-center text-title-3 font-bold text-slate-900" role="status" aria-live="polite">
        {title}
      </p>

      <div
        className="mt-6 h-3 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label={title}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-baro-blue transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-right text-label-1 font-semibold text-slate-500">{pct}%</p>

      <ul className="mt-4 space-y-3">
        {steps.map((label, i) => {
          const done = i < doneCount;
          const active = i === doneCount;
          return (
            <li key={label} className="flex items-center gap-3 text-body-2">
              <span
                className={
                  done
                    ? "flex size-6 items-center justify-center rounded-full bg-baro-blue text-white"
                    : active
                      ? "size-6 rounded-full border-2 border-baro-blue motion-safe:animate-pulse"
                      : "size-6 rounded-full border-2 border-slate-200"
                }
              >
                {done && <Check className="size-4" aria-hidden />}
              </span>
              <span className={done ? "text-slate-500" : active ? "font-semibold text-slate-900" : "text-slate-400"}>{label}</span>
            </li>
          );
        })}
      </ul>

      <p className="mt-8 rounded-xl bg-slate-50 px-4 py-3 text-center text-body-3 text-slate-600 transition-opacity">{tip}</p>
    </div>
  );
}

const GENERATING_TIPS = [
  "알고 계셨나요? 중장년 채용 기업의 절반 이상이 \"써 보니 괜찮다\"고 답했어요.",
  "답변하신 경험에 맞춰 다음 질문을 고르고 있어요.",
  "직업진단을 마치면 맞는 공고와 지원금도 함께 골라 드려요.",
];
const SUBMITTING_TIPS = ["결과에는 잘 맞는 직업, 필요한 자격, 지금 지원할 수 있는 공고가 나와요."];

const STAGES = ["기본 정보", "맞춤 질문", "마무리"];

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
        startedAt,
      });
      router.push(`/assessment/result/${sessionId}`);
    } catch (err) {
      submitting.current = false;
      const message = err instanceof Error && err.message.includes("오늘은") ? err.message : "결과를 만들지 못했어요. 다시 시도해 주세요.";
      setError(message);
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

  if (phase === "generating") {
    return (
      <WaitingScreen
        title="다음 질문을 준비하고 있어요"
        steps={["답변 확인하기", "경험에 맞는 질문 고르기", "질문 정리하기"]}
        expectSeconds={18}
        tips={GENERATING_TIPS}
      />
    );
  }
  if (phase === "submitting") {
    return (
      <WaitingScreen
        title="결과를 정리하고 있어요"
        steps={["답변 점수 내기", "잘 맞는 직업 찾기", "필요한 자격 · 공고 확인"]}
        expectSeconds={6}
        tips={SUBMITTING_TIPS}
      />
    );
  }

  if (!question || !value) return null;

  return (
    <div className="mx-auto max-w-xl px-4 pt-6 pb-32">
      {/* 세 단계 표시: 지금 어디쯤인지 한눈에. 회원에게는 일반 직업진단처럼 보이게 "AI" 표시는 하지 않는다. */}
      <ol className="mb-4 grid grid-cols-3 gap-1.5" aria-label="진행 단계">
        {STAGES.map((label, i) => {
          const state = i < stage ? "done" : i === stage ? "now" : "todo";
          return (
            <li key={label} className="text-center" aria-current={state === "now" ? "step" : undefined}>
              <div className={state === "todo" ? "h-1.5 rounded-full bg-slate-100" : "h-1.5 rounded-full bg-baro-blue"} />
              <span
                className={
                  state === "now"
                    ? "mt-1.5 block text-label-1 font-bold text-baro-blue-600"
                    : state === "done"
                      ? "mt-1.5 block text-label-1 font-semibold text-slate-500"
                      : "mt-1.5 block text-label-1 text-slate-400"
                }
              >
                {state === "done" ? "✓ " : ""}
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="flex items-end justify-between">
        <p className="text-body-2 font-bold text-slate-900">{cheer(step, total)}</p>
        <p className="text-label-1 font-semibold text-slate-500">
          {step} / {total} · 약 {Math.max(1, Math.ceil(((total - step + 1) * SECONDS_PER_QUESTION) / 60))}분 남음
        </p>
      </div>
      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-baro-blue transition-all duration-500" style={{ width: `${Math.round((step / total) * 100)}%` }} />
      </div>

      {phase === "fixed" && index === 0 && setup.assessmentPoints > 0 && (
        <p className="mt-5 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-body-3 font-medium text-amber-800">
          <Coins className="size-5 shrink-0 text-amber-500" aria-hidden />
          끝까지 하면 {POINT_NAME} {setup.assessmentPoints.toLocaleString("ko-KR")}P를 드려요.
        </p>
      )}

      {phase === "followup" && index === 0 && (
        <p className="mt-5 rounded-xl bg-baro-blue-50 px-4 py-3 text-body-3 font-medium text-baro-blue-600">
          기본 정보 끝! 이제 회원님 답변에 맞춘 질문이에요.
        </p>
      )}
      {isClosing && question.id === firstClosingId && (
        <p className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-body-3 font-medium text-emerald-700">
          마무리 질문 2개만 남았어요.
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
