"use client";

import { useRouter } from "next/navigation";
import { Check, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { REGION_LABELS } from "@/lib/labels";
import type { AssessmentQuestion } from "@/types";
import { QuestionRenderer, parseScaleEndpointLabels, type AnswerValue } from "@/features/assessment/question-renderer";
import { CustomQualificationInput } from "@/features/profile/custom-qualification-input";

/*
  앱 직업진단 조각(확정안 assessment.tsx, 12/9 10차 7dbd86c).
  - AssessHeader: 시작 · 결과 화면 머리 "← 홈"(위로 밀어도 남음) + 오른쪽 작은 제목. 앱 위쪽 줄(SELF_HEADED)이 비운 상태바 자리를 같은 색으로 덮는다
  - AppQuestionInput: 질문 화면 답 칸. 고른 칸은 연한 파랑 + 파란 테두리 + 체크, 점수 질문은 양 끝 뜻을 위에 크게 · 칸을 크게(12/9).
    문항 · 답 모양(AnswerValue)은 운영 진단 그대로라 저장 · 채점이 같다. 확정안에 없는 답 모양(숫자 · 글 · 월급)은 웹 칸(QuestionRenderer)을 그대로 쓴다
*/

export function AssessHeader({ label = "홈", fallback = "/", title }: { label?: string; fallback?: string; title?: string }) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center justify-between pr-5">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
          aria-label={`뒤로, ${label}`}
          className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800"
        >
          <ChevronLeft className="size-6" aria-hidden />
          {label}
        </button>
        {title && <span className="text-body-2 font-semibold text-slate-900">{title}</span>}
      </div>
    </header>
  );
}

/** 점수 질문의 양 끝 뜻("1(부담스럽다) ~ 5(자신있다)" 꼴 설명). 있으면 질문 아래 설명 대신 칸 위에 크게 */
export function scaleEnds(question: AssessmentQuestion): { min: string; max: string } | null {
  return question.answerType === "SCALE" ? parseScaleEndpointLabels(question.description) : null;
}

// 고른 선택지도 글자 굵기는 그대로 둔다(색 · 테두리 · 바탕 · 체크로 구분). 굵어지면 글자 폭이 늘어 줄바꿈이 달라지고 선택지가 움직인다(12/10 실기기 피드백)
const optionClass = (on: boolean) =>
  cn(
    "flex min-h-15 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-body-1 font-medium",
    on ? "border-baro-blue bg-blue-50 text-baro-blue" : "border-slate-300 text-slate-800",
  );

export function AppQuestionInput({ question, value, onChange }: { question: AssessmentQuestion; value: AnswerValue; onChange: (v: AnswerValue) => void }) {
  const options = question.options ?? [];

  if (question.answerType === "SINGLE") {
    const current = value.type === "SINGLE" ? value.optionId : undefined;
    return (
      <div role="radiogroup" aria-label={question.questionText} className={cn(options.length > 6 ? "grid grid-cols-2 gap-2" : "space-y-2")}>
        {options.map((o) => {
          const on = current === o.id;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => onChange({ type: "SINGLE", optionId: o.id })} className={optionClass(on)}>
              <span className="flex-1 break-keep">{o.optionText}</span>
              {/* 체크 자리는 고르기 전에도 비워 둔다 — 고르는 순간 글 칸이 좁아져 줄바꿈이 바뀌지 않게 */}
              <Check className={cn("size-5 shrink-0 text-baro-blue", !on && "invisible")} strokeWidth={2.8} aria-hidden />
            </button>
          );
        })}
      </div>
    );
  }

  if (question.answerType === "MULTI" || question.answerType === "QUALIFICATION_MULTI") {
    const current = value.type === "MULTI" ? value.optionIds : [];
    const customTexts = value.type === "MULTI" ? (value.customTexts ?? []) : [];
    return (
      <div className="space-y-2">
        {options.map((o) => {
          const on = current.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ type: "MULTI", optionIds: on ? current.filter((id) => id !== o.id) : [...current, o.id], customTexts })}
              className={optionClass(on)}
            >
              <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on ? "border-baro-blue bg-baro-blue text-white" : "border-slate-300")}>
                {on && <Check className="size-4" aria-hidden />}
              </span>
              <span className="flex-1 break-keep">{o.optionText}</span>
            </button>
          );
        })}
        {/* 자격 문항은 목록에 없는 자격을 직접 적을 수 있다(웹과 같다) */}
        {question.answerType === "QUALIFICATION_MULTI" && (
          <CustomQualificationInput
            className="mt-4"
            values={customTexts}
            reserved={options.map((o) => o.optionText)}
            onChange={(next) => onChange({ type: "MULTI", optionIds: current, customTexts: next })}
          />
        )}
        <p className="pt-2 text-center text-body-2 break-keep text-slate-600">해당하는 항목이 없으면 고르지 않고 다음으로 넘어가도 돼요.</p>
      </div>
    );
  }

  if (question.answerType === "SCALE") {
    const min = question.minScale ?? 1;
    const max = question.maxScale ?? 5;
    const current = value.type === "SCALE" ? value.value : undefined;
    const ends = scaleEnds(question) ?? { min: `${min}점`, max: `${max}점` };
    const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    return (
      <>
        {/* 12/9: 숫자만으로는 감이 덜 와서, 양 끝 뜻을 위에 크게 · 칸은 크게 · 고른 칸은 파랑 */}
        <p className="flex justify-between gap-4 text-body-1 font-semibold break-keep text-slate-800">
          <span>← {ends.min}</span>
          <span className="text-right">{ends.max} →</span>
        </p>
        <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>
          {values.map((n) => {
            const on = current === n;
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                aria-label={`${n}점${n === min ? ` ${ends.min}` : n === max ? ` ${ends.max}` : ""}`}
                onClick={() => onChange({ type: "SCALE", value: n })}
                className={cn(optionClass(on), "min-h-16 justify-center px-0")}
              >
                <span className="text-title-3 leading-none">{n}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  }

  if (question.answerType === "REGION") {
    const current = value.type === "REGION" ? value.sido : undefined;
    return (
      <div role="radiogroup" aria-label={question.questionText} className="grid grid-cols-3 gap-2">
        {Object.entries(REGION_LABELS).map(([code, label]) => {
          const on = current === code;
          return (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange({ type: "REGION", sido: code })}
              className={cn(optionClass(on), "min-h-14 justify-center px-2 text-center")}
            >
              {label}
            </button>
          );
        })}
      </div>
    );
  }

  // 숫자 · 글 · 월급 범위: 확정안에 없는 답 모양이라 웹 칸 그대로
  return <QuestionRenderer question={question} value={value} onChange={onChange} />;
}
