"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, UserRound } from "lucide-react";
import { unblockApplicantAction } from "@/features/employer/applicant-safety-actions";
import type { BlockedApplicantItem } from "@/services/employer/blocked-applicant.service";
import { AppScreenHeader } from "./app-screen-header";
import { BossEmpty, BossScreen } from "./app-boss-parts";

/*
  앱 사장님 더보기 › 차단한 지원자(12/11 스토어 검수). 지원자 칸의 "차단하기"로 막은 사람을 보고 "차단 풀기"로 풀 수 있다.
  풀어도 취소된 지원은 돌아오지 않는다(지원자가 다시 지원하면 된다) — 아래 안내에 적었다.
*/
export function AppBossBlockedApplicants({ items }: { items: BlockedApplicantItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const unblock = (id: string) => {
    setBusy(id);
    setError(null);
    start(async () => {
      const r = await unblockApplicantAction(id);
      setBusy(null);
      if (!r.ok) {
        setError(r.error ?? "풀지 못했어요.");
        return;
      }
      router.refresh();
    });
  };

  return (
    <BossScreen>
      <AppScreenHeader label="더보기" fallback="/employer/more" />
      <div className="px-5 pb-8">
        <h1 className="pt-1 text-title-2 font-bold text-slate-900">차단한 지원자</h1>
        <p className="mt-1 text-body-2 break-keep text-slate-600">차단한 지원자는 사장님 공고에 지원할 수 없어요. 풀면 다시 지원할 수 있어요.</p>
        {items.length ? (
          <ul className="mt-5 divide-y divide-slate-100 rounded-card bg-white px-5">
            {items.map((it) => (
              <li key={it.applicantUserId} className="flex min-h-16 items-center gap-3 py-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
                  <UserRound className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body-1 font-semibold break-keep text-slate-900">{it.name}</span>
                  <span className="block text-body-3 text-slate-500">{new Date(it.blockedAt).toLocaleDateString("ko-KR")} 차단</span>
                </span>
                <button
                  type="button"
                  onClick={() => unblock(it.applicantUserId)}
                  disabled={busy !== null}
                  className="flex h-11 shrink-0 items-center rounded-xl border border-slate-300 bg-white px-4 text-body-2 font-semibold text-slate-800 disabled:opacity-50"
                >
                  {busy === it.applicantUserId ? "푸는 중…" : "차단 풀기"}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <BossEmpty icon={Ban} title="차단한 지원자가 없어요" desc="지원자 칸 맨 아래 '차단하기'로 막을 수 있어요." />
        )}
        {error && (
          <p role="alert" className="mt-3 text-body-2 font-semibold break-keep text-rose-600">
            {error}
          </p>
        )}
      </div>
    </BossScreen>
  );
}
