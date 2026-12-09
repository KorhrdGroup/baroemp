"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ASSESS_QUICK, assessStartHref } from "@/lib/app-shell/assess-view";
import { AppArt } from "./app-art";
import { AssessHeader } from "./app-assessment-parts";
import { askLogin } from "./app-login-ask";

/*
  앱 직업진단 시작 화면(확정안 assessment.tsx Intro, 12/9 10차). (site)/assessment/page.tsx 가 앱 요청이고 지난 결과가 없을 때만 그린다(결과가 있으면 결과로).
  - 머리 "← 홈" · 소개 카드(직업진단 · 약 3~5분 · 결과 바로 확인, 오리 진단 그림) · "지금까지 해 온 일" 빠른 고르기 · 이렇게 진행돼요 · 결과 예시 · 아래 붙은 "직업진단 시작하기"
  - 빠른 고르기는 그 답을 채운 채 진단을 연다(운영 문항 "가장 오래 일한 분야"의 같은 선택지, assess-view ASSESS_QUICK)
  - 진단은 운영과 같이 로그인한 회원만(결과를 계정에 남기고 맞춤 질문에 비용이 든다). 손님이 누르면 앱 로그인 시트를 띄우고, 로그인 뒤 진단으로 이어 간다
*/

const STEPS = [
  { title: "경력·희망 조건 고르기", body: "해 온 일과 원하는 근무 조건을 골라요." },
  { title: "성향 문항에 답하기", body: "어떤 일이 편한지 쉬운 질문 몇 개에 답해요." },
  { title: "맞는 직업 확인하기", body: "적합도와 준비도를 바로 보여드려요." },
];
/* 결과 예시(실제 결과가 아닌 보기 — 웹 소개 화면과 같은 셋) */
const EXAMPLE = [
  { name: "요양보호사", tag: "바로 지원 가능" },
  { name: "시설 경비원", tag: "바로 지원 가능" },
  { name: "조리 보조원", tag: "자격 준비 필요" },
];

export function AppAssessmentIntro() {
  const router = useRouter();
  const [going, setGoing] = useState(false);
  const start = (field?: string) => {
    const href = assessStartHref(field);
    // 손님: 로그인 시트(로그인 뒤 진단으로). 회원: 바로 진단
    if (askLogin("login", href)) return;
    setGoing(true);
    router.push(href);
  };

  return (
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AssessHeader />
      <div className="space-y-4 px-5 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <section className="rounded-card bg-white p-6">
          <p className="flex flex-wrap gap-1.5">
            {["직업진단", "약 3~5분", "결과 바로 확인"].map((t) => (
              <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
                {t}
              </span>
            ))}
          </p>
          <div className="mt-4 flex items-start justify-between gap-3">
            <h1 className="text-title-1 leading-[1.3] font-bold tracking-[-0.02em] break-keep text-slate-900">
              나에게 맞는 직업을
              <br />
              알려드려요
            </h1>
            <AppArt name="assess" priority className="size-16 shrink-0" />
          </div>
          <p className="mt-3 text-body-1 break-keep text-slate-700">경력, 희망 조건, 성향을 바탕으로 지금 도전하기 좋은 직업과 준비할 것을 알려드려요.</p>
        </section>

        <section className="rounded-card bg-white p-6">
          <h2 className="text-title-3 font-semibold text-slate-900">지금까지 해 온 일을 골라 주세요</h2>
          <p className="mt-1 text-body-2 text-slate-700">어렵지 않아요. 해 온 일부터 고르면 돼요.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {ASSESS_QUICK.map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={going}
                onClick={() => start(q.field)}
                className="flex h-15 items-center justify-center rounded-xl bg-baro-field px-2 text-body-1 font-semibold break-keep text-slate-900"
              >
                {q.label}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-card bg-white p-6">
          <h2 className="text-title-3 font-semibold text-slate-900">이렇게 진행돼요</h2>
          <ol className="mt-4 space-y-4">
            {STEPS.map((s, k) => (
              <li key={s.title} className="flex gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-body-2 font-semibold text-white">{k + 1}</span>
                <span>
                  <span className="block text-body-1 font-semibold text-slate-900">{s.title}</span>
                  <span className="mt-0.5 block text-body-2 break-keep text-slate-700">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-card bg-white p-6">
          <h2 className="text-title-3 font-semibold text-slate-900">결과 예시</h2>
          <ul className="mt-3 divide-y divide-border">
            {EXAMPLE.map((e) => (
              <li key={e.name} className="flex items-center justify-between py-3.5">
                <span className="text-body-1 font-semibold text-slate-900">{e.name}</span>
                <span className={cn("rounded-md px-2 py-1 text-body-3 font-semibold", e.tag.startsWith("바로") ? "bg-slate-800 text-white" : "bg-baro-field text-slate-700")}>{e.tag}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="px-1 text-body-3 break-keep text-slate-600">
          검사 결과는 취업을 약속하는 것이 아니라 적합도와 준비도를 바탕으로 한 참고 정보예요. 입력하신 정보는 맞춤 추천에만 쓰여요.
        </p>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 bg-baro-field/95 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur">
        <button
          type="button"
          disabled={going}
          onClick={() => start()}
          className="mx-auto flex h-14 w-full max-w-xl items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
        >
          {going ? (
            <Loader2 className="size-5 animate-spin" aria-label="진단을 여는 중" />
          ) : (
            <>
              직업진단 시작하기
              <ArrowRight className="size-5" aria-hidden />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
