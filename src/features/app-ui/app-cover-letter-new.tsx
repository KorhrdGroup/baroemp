"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Check, ChevronLeft, FileText, HandHeart, Plus, Sparkles, User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CoverLetterTemplateQuestion, ExperienceBankItem } from "@/types";
import type { QuestionCatalogEntry } from "@/lib/cover-letter/questions";
import { MAX_COVER_QUESTIONS, initialExperiencePick, templateQuestions, toggleQuestionPick } from "@/lib/app-shell/cover-letter-view";
import { createCoverLetterAction } from "@/features/cover-letter/cover-letter-actions";
import { ExperienceSheet } from "./app-resume-docs";

/*
  앱 새 자기소개서(확정안 cover-letter.tsx CoverLetterNew, 12/9 59a672e). (site)/cover-letter/new/page.tsx 가 앱 요청일 때만 그린다. 웹 작성 시작 화면은 그대로.
  - 머리(위로 밀어도 남음): 첫 단계는 "← 이력서", 그다음은 "← 이전" · "n / 3" · 세 칸 막대
  - 1 양식 고르기: 카드를 누르면 바로 다음. 직업진단 결과에 맞는 양식은 파란 테두리 · "진단 결과 추천" 딱지
  - 2 문항 고르기: 양식의 추천 문항을 미리 골라 둔다. 고른 알약은 연한 파랑 + 체크, 최대 6개. 아래 중복 목록 · 엄지 표시는 뺐다. 이름(선택)
  - 3 넣을 경험 고르기: 처음엔 전부(경험 보기의 "이 경험으로 자기소개서 쓰기"(?exp=)로 왔으면 그 경험만). "+ 경험 더하기"는 이력서 탭과 같은 경험 시트
  - 아래 붙은 단추: 다음 → "자기소개서 만들기"(만든 뒤 고치기 화면으로)
  만들기는 웹과 같은 액션(createCoverLetterAction, 문항 · 고른 경험 · 이력서 · 진단 직업을 함께). 경험 저장도 웹 경험뱅크 액션.
  확정안에 없는 웹 기능(문항 직접 쓰기 · 문항 글 고치기)은 앱에서 뺐다 — 고르는 문항만 담고, 고치기 화면은 웹에서.
*/

export interface AppCoverTemplate {
  id: string;
  code: string;
  name: string;
  description?: string;
  questions: CoverLetterTemplateQuestion[];
}

/** 양식 그림(확정안: 일반 사람 · 중장년 가방 · 돌봄 손). 관리자가 더한 양식은 문서 그림 */
const TEMPLATE_ICON: Record<string, typeof User> = { GENERAL: User, MIDLIFE: Briefcase, CARE_WELFARE: HandHeart };

const STEP_TITLES = ["어떤 자기소개서를 만들까요?", "담을 문항을 골라 주세요", "자기소개서에 넣을 내 경험 고르기"];
const STEP_HELP = [
  "골라 주시면 그에 맞는 문항을 미리 담아 드려요. 문항은 다음 단계에서 바꿀 수 있어요.",
  `최대 ${MAX_COVER_QUESTIONS}개까지 담을 수 있어요. 나중에 편집 화면에서도 바꿀 수 있어요.`,
  "여기서 고른 경험을 재료로 AI가 문항별 초안을 써 드려요. 지금 없어도 괜찮아요.",
];

export function AppCoverLetterNew({
  templates,
  catalog,
  recommendedCode,
  experiences: initialExperiences,
  initialExp,
  initialTitle,
  resumeId,
  targetOccupationId,
}: {
  templates: AppCoverTemplate[];
  catalog: QuestionCatalogEntry[];
  /** 직업진단 결과로 추천하는 양식 code(없으면 딱지 없음) */
  recommendedCode: string | null;
  experiences: ExperienceBankItem[];
  /** 경험 보기에서 왔을 때 미리 골라 둘 경험(?exp=) */
  initialExp?: string;
  initialTitle?: string;
  resumeId?: string;
  targetOccupationId?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [tpl, setTpl] = useState(templates[0]);
  const [qs, setQs] = useState<CoverLetterTemplateQuestion[]>([]);
  const [title, setTitle] = useState(initialTitle ?? "");
  const [exps, setExps] = useState(initialExperiences);
  const [chosen, setChosen] = useState<string[]>(() => initialExperiencePick(initialExperiences.map((e) => e.id), initialExp));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, startCreate] = useTransition();

  const goStep = (k: number) => {
    setStep(k);
    setError(null);
    window.scrollTo({ top: 0 });
  };
  const create = () => {
    setError(null);
    startCreate(async () => {
      try {
        const detail = await createCoverLetterAction({
          templateId: tpl.id,
          title: title.trim() || undefined,
          resumeId,
          targetOccupationId,
          questions: qs,
          experienceBankIds: chosen,
        });
        router.replace(`/cover-letter/${detail.coverLetter.id}/edit`);
      } catch (err) {
        // 운영에서는 서버 오류 글이 영어 안내로 바뀌므로 같은 한국어 안내로
        console.error(err);
        setError("자기소개서를 만들지 못했어요. 잠시 뒤 다시 해 주세요.");
      }
    });
  };

  return (
    // ah-tight: 큰 글씨일 때 카드 안 · 양옆 여백을 줄인다(globals.css, 확정안 입력 화면 zz-tight 와 같은 규칙). 아래 단추 줄은 sticky 라 내용을 가리지 않는다
    <div className="ah-tight mx-auto flex min-h-dvh max-w-xl flex-col bg-white">
      {/* 머리: 위로 밀어도 남는다. 앱 위쪽 줄이 비워 둔 상태바 자리를 흰색으로 덮는다(SELF_HEADED) */}
      <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <button
            type="button"
            disabled={creating}
            onClick={() => (step ? goStep(step - 1) : window.history.length > 1 ? router.back() : router.push("/resume"))}
            aria-label={step ? "이전 단계" : "뒤로, 이력서"}
            className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800"
          >
            <ChevronLeft className="size-6" aria-hidden />
            {step ? "이전" : "이력서"}
          </button>
          <span className="text-body-2 font-medium text-slate-600">{step + 1} / 3</span>
        </div>
        <ol aria-hidden className="flex gap-1 px-5">
          {[0, 1, 2].map((k) => (
            <li key={k} className={cn("h-1.5 flex-1 rounded-full transition-colors", k <= step ? "bg-slate-800" : "bg-slate-200")} />
          ))}
        </ol>
      </header>

      <div key={step} className="ah-swap flex-1 px-5 pt-7 pb-6 [html[data-ah-big]_&]:pt-5">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{STEP_TITLES[step]}</h1>
        <p className="mt-2 text-body-2 break-keep text-slate-700">{STEP_HELP[step]}</p>

        {step === 0 && (
          <ul className="mt-6 space-y-3">
            {templates.map((t) => {
              const Icon = TEMPLATE_ICON[t.code] ?? FileText;
              const recommended = t.code === recommendedCode;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setTpl(t);
                      setQs(templateQuestions(t.questions));
                      goStep(1);
                    }}
                    className={cn("flex w-full items-start gap-4 rounded-card border p-5 text-left", recommended ? "border-baro-blue" : "border-slate-200")}
                  >
                    <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", recommended ? "bg-blue-50 text-baro-blue" : "bg-baro-field text-slate-700")}>
                      <Icon className="size-6" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-body-1 font-semibold break-keep text-slate-900">{t.name}</span>
                        {/* 직업진단 결과에 맞는 양식에 추천(12/9) */}
                        {recommended && <span className="rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold text-white">진단 결과 추천</span>}
                      </span>
                      {t.description && <span className="mt-0.5 block text-body-2 break-keep text-slate-700">{t.description}</span>}
                      <span className="mt-2 block text-body-3 font-medium text-slate-600">문항 {templateQuestions(t.questions).length}개</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {step === 1 && (
          <>
            {/* 12/9: 고른 문항은 연한 파랑 + 체크. 엄지 표시와 아래 중복 목록은 뺐다. 양식의 추천 문항은 미리 골라져 있다 */}
            <p className="mt-5 flex items-center justify-between gap-3 text-body-2 font-medium text-slate-700">
              <span className="break-keep">{tpl.name} 추천 문항을 미리 골라 두었어요</span>
              <span className={cn("shrink-0 font-semibold", qs.length ? "text-baro-blue" : "text-slate-500")}>
                {qs.length} / {MAX_COVER_QUESTIONS}
              </span>
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {catalog.map((c) => {
                const on = qs.some((x) => x.questionType === c.questionType);
                const full = !on && qs.length >= MAX_COVER_QUESTIONS;
                return (
                  <li key={c.questionType}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={full}
                      onClick={() => setQs((list) => toggleQuestionPick(list, c))}
                      className={cn(
                        "flex h-11 items-center gap-1 rounded-full border px-4 text-body-2 disabled:opacity-40",
                        on ? "border-baro-blue bg-blue-50 font-semibold text-baro-blue" : "border-slate-300 font-medium text-slate-800",
                      )}
                    >
                      {on && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                      {c.label}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!qs.length && <p className="mt-4 text-body-2 text-slate-600">문항을 한 개 이상 골라야 다음으로 갈 수 있어요.</p>}
            <label className="mt-6 block text-body-2 font-medium text-slate-700">
              자기소개서 이름 (선택)
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                placeholder="예: 요양보호사 지원용 자기소개서"
                className="mt-1.5 h-13 w-full rounded-xl border border-slate-300 px-4 text-body-1 text-slate-900 placeholder:text-slate-400"
              />
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <div className="mt-6 flex items-center justify-between gap-3">
              <p className="min-w-0 text-body-2 font-medium break-keep text-slate-700">
                {exps.length ? `${exps.length}개 중 ${chosen.length}개를 골랐어요` : "아직 적어 둔 경험이 없어요"}
              </p>
              <button type="button" onClick={() => setAdding(true)} className="-mr-1 flex h-10 shrink-0 items-center gap-0.5 px-1 text-body-2 font-medium text-slate-700">
                <Plus className="size-4" aria-hidden />
                경험 더하기
              </button>
            </div>
            {exps.length === 0 && (
              // 확정안에 없는 빈 모양: 경험이 없어도 만들 수 있다는 것과 첫 경험 적기를 함께(웹과 같은 말)
              <p className="mt-3 rounded-xl bg-baro-field px-4 py-4 text-body-2 break-keep text-slate-700">일하며 겪은 일을 하나만 적어 두면, AI가 그걸 자기소개서 문장으로 바꿔 드려요.</p>
            )}
            <ul className="mt-3 space-y-2">
              {exps.map((e) => {
                const on = chosen.includes(e.id);
                const summary = (e.result || e.action || e.situation || e.task || "").trim();
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setChosen((xs) => (on ? xs.filter((x) => x !== e.id) : [...xs, e.id]))}
                      className={cn("flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left", on ? "border-slate-800" : "border-slate-300")}
                    >
                      <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border", on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
                        {on && <Check className="size-4" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-body-1 font-semibold break-keep text-slate-900">{e.title}</span>
                        {summary && <span className="block truncate text-body-2 text-slate-600 [html[data-ah-big]_&]:line-clamp-2 [html[data-ah-big]_&]:whitespace-normal">{summary}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {step > 0 && (
        <div className="sticky bottom-0 bg-white px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {error && (
            <p role="alert" className="pb-2 text-body-2 font-medium break-keep text-baro-danger">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={!qs.length || creating}
            aria-busy={creating}
            onClick={() => (step === 1 ? goStep(2) : create())}
            className="flex h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            {step === 2 && !creating && <Sparkles className="size-5" aria-hidden />}
            {step === 1 ? "다음" : creating ? "만드는 중…" : "자기소개서 만들기"}
          </button>
        </div>
      )}
      {adding && (
        <ExperienceSheet
          onClose={() => setAdding(false)}
          // 방금 적은 경험은 쓰려고 적은 것이라 골라 둔다(웹과 같다)
          onSaved={(e) => {
            setExps((xs) => [e, ...xs]);
            setChosen((xs) => [...xs, e.id]);
          }}
        />
      )}
    </div>
  );
}
