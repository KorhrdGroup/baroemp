"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { SIGNUP_SOURCE_OPTIONS, type SignupSource } from "@/lib/acquisition/channels";
import { saveSignupSourceAction } from "./onboarding-actions";

/**
 * 가입 직후 한 번 묻는 "어떻게 알고 오셨어요?". 앱은 어디서 보고 설치했는지 스토어가 알려 주지 않아 직접 묻는다.
 * 환영 화면 앞에 둔다: 내 정보 입력은 "나중에 하기"로 절반 가까이 건너뛰어(12-16 기준 21명 중 9명) 그 안에 넣으면 답이 모이지 않는다.
 * 하나 누르면 바로 넘어간다. 저장을 기다리지 않고, 실패해도 가입 흐름을 막지 않는다.
 */
export function SignupSourceStep({ inApp, onDone }: { inApp: boolean; onDone: () => void }) {
  const [picked, setPicked] = useState<SignupSource | null>(null);

  function pick(code: SignupSource) {
    if (picked) return;
    setPicked(code);
    saveSignupSourceAction(code).catch(() => undefined);
    // 고른 표시가 눈에 보인 뒤 넘어간다.
    window.setTimeout(onDone, 250);
  }

  function skip() {
    if (picked) return;
    saveSignupSourceAction(null).catch(() => undefined);
    onDone();
  }

  return (
    <div
      data-wizard="true"
      className={cn(
        "draft3-theme flex flex-col bg-white pt-10 pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
        inApp ? "min-h-[calc(100dvh-env(safe-area-inset-top))]" : "min-h-[calc(100dvh-4rem)]",
      )}
    >
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4">
        <h2 className="text-center text-title-2 leading-[1.4] font-extrabold break-keep text-slate-900">어떻게 알고 오셨어요?</h2>
        <p className="mt-3 text-center text-body-2-reading font-medium break-keep text-slate-600">
          하나만 눌러주세요. 안 고르셔도 괜찮아요.
        </p>
        <div className="mt-7 grid grid-cols-2 gap-2.5">
          {SIGNUP_SOURCE_OPTIONS.map((o) => (
            <button
              key={o.code}
              type="button"
              aria-pressed={picked === o.code}
              onClick={() => pick(o.code)}
              className={cn(
                "flex min-h-15 items-center justify-center rounded-xl border px-3 py-2.5 text-center text-body-2 leading-snug font-medium break-keep",
                picked === o.code ? "border-brand-blue-600 bg-brand-blue-50 text-baro-blue-600" : "border-border bg-white text-slate-700",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={skip}
          className="mt-auto flex h-12 w-full items-center justify-center rounded-xl text-body-2 font-medium text-slate-600"
        >
          건너뛰기
        </button>
      </div>
    </div>
  );
}
