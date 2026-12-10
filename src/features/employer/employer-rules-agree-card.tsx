"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ShieldCheck } from "lucide-react";
import { agreeEmployerRulesAction } from "./employer-actions";

/** 이용 규칙에 아직 동의하지 않은 기존 사장님께 보드 맨 위에 띄우는 동의 카드(설계 4-4). */
export function EmployerRulesAgreeCard() {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mp-rise mt-6 rounded-card bg-amber-50 p-6 sm:p-8" style={{ ["--mp-d" as string]: "60ms" }}>
      <p className="flex items-center gap-2 text-title-3 font-bold text-amber-900">
        <ShieldCheck aria-hidden className="size-6" />
        사장님 이용 규칙에 동의해 주세요
      </p>
      <p className="mt-2 text-body-2 font-medium break-keep text-slate-700">
        구직자를 지키려고 공고 규칙을 새로 정했어요. 동의해야 공고를 올리거나 고칠 수 있어요.
      </p>
      <label className="mt-4 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-baro-blue"
        />
        <span className="text-body-2 font-semibold break-keep text-slate-900">
          <span className="text-baro-blue-600">[필수]</span> 사장님 이용 규칙에 동의해요(금지 공고 · 무관용)
        </span>
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!checked || pending}
          onClick={() => start(async () => setError((await agreeEmployerRulesAction()).error ?? null))}
          className="h-12 rounded-xl bg-baro-blue px-6 text-body-2 font-bold text-white disabled:opacity-50"
        >
          {pending ? "저장하는 중…" : "동의하기"}
        </button>
        <Link href="/employer/rules" target="_blank" className="text-body-3 font-semibold text-baro-blue-600 underline underline-offset-2">
          사장님 이용 규칙 보기
        </Link>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-body-3 font-semibold text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
