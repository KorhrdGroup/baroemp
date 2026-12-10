"use client";

import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { AI_CONSENT_POLICY_HREF } from "@/lib/ai/ai-consent";
import { cn } from "@/lib/utils";
import { kstDate } from "@/lib/utils/kst-time";
import { revokeAiConsentAction } from "./ai-consent-actions";

/*
  "AI 기능 사용 동의" 상태와 철회(앱 설정 · 웹 내 정보). 동의는 AI 단추를 처음 누를 때 동의 창에서만 받는다 —
  여기서는 보고 철회만 한다. 철회하면 다음에 AI 를 쓸 때 다시 묻는다.
*/

function useRevoke(initialConsentAt: string | null) {
  const [consentAt, setConsentAt] = useState(initialConsentAt);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const revoke = () => {
    setError(null);
    start(async () => {
      try {
        const res = await revokeAiConsentAction();
        if (res.ok) setConsentAt(null);
        else setError(res.error);
      } catch {
        setError("철회하지 못했어요. 잠시 후 다시 시도해 주세요.");
      }
    });
  };
  return { consentAt, error, pending, revoke };
}

/** 동의 날짜(한국 날짜, 연도 포함) "2026.12.10" — 해가 바뀌어도 언제 동의했는지 알 수 있게 */
const consentDate = (iso: string) => kstDate(iso).replaceAll("-", ".");

const STATUS_OFF = "동의하지 않았어요. AI 기능을 처음 쓸 때 물어봐요.";

/** 웹 내 정보(/mypage/account) 카드 한 장 */
export function AiConsentSettingCard({ initialConsentAt }: { initialConsentAt: string | null }) {
  const { consentAt, error, pending, revoke } = useRevoke(initialConsentAt);
  return (
    <div className="rounded-card bg-white p-6 sm:px-8">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-body-1 font-semibold text-slate-900">AI 기능 사용 동의</p>
          <p className="mt-0.5 text-body-2 font-medium break-keep text-slate-600">
            {consentAt
              ? `${consentDate(consentAt)}에 동의했어요. AI 점검 · 다듬기 · 초안 · 직업진단 맞춤 질문 · 진단 요약을 쓸 때 작성 내용이 Anthropic(미국)의 AI로 전송돼요.`
              : STATUS_OFF}{" "}
            <a href={AI_CONSENT_POLICY_HREF} target="_blank" rel="noopener" className="underline underline-offset-2">
              자세히 보기
            </a>
          </p>
        </div>
        {consentAt && (
          <button
            type="button"
            onClick={revoke}
            disabled={pending}
            aria-busy={pending}
            className="h-10 shrink-0 rounded-xl border border-slate-300 px-4 text-body-2 font-semibold text-slate-700 disabled:opacity-60"
          >
            {pending ? "철회하는 중…" : "동의 철회"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-body-2 font-medium text-baro-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** 앱 설정 "계정" 칸 안의 한 줄(li) */
export function AppAiConsentRow({ initialConsentAt }: { initialConsentAt: string | null }) {
  const { consentAt, error, pending, revoke } = useRevoke(initialConsentAt);
  return (
    <li className="px-5 py-3">
      <div className="flex min-h-10 items-center gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">AI 기능 사용 동의</span>
          <span className="block text-body-2 break-keep text-slate-600">{consentAt ? `${consentDate(consentAt)} 동의함` : STATUS_OFF}</span>
        </span>
        {consentAt && (
          <button
            type="button"
            onClick={revoke}
            disabled={pending}
            aria-busy={pending}
            className={cn("h-11 shrink-0 rounded-xl bg-slate-100 px-4 text-body-2 font-semibold text-slate-800", pending && "opacity-60")}
          >
            {pending ? "철회 중…" : "철회"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-body-2 font-medium text-baro-danger">
          {error}
        </p>
      )}
    </li>
  );
}
