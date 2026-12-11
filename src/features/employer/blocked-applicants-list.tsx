"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, UserRound } from "lucide-react";
import { unblockApplicantAction } from "@/features/employer/applicant-safety-actions";
import type { BlockedApplicantItem } from "@/services/employer/blocked-applicant.service";
import { kstDate } from "@/lib/utils/kst-time";

/**
 * 웹 사장님 보드 › 차단한 지원자(12/11). 앱(app-boss-blocked-applicants)과 같은 일을 웹 모양으로.
 * 풀어도 취소된 지원은 돌아오지 않는다(지원자가 다시 지원하면 된다).
 */
export function BlockedApplicantsList({ items }: { items: BlockedApplicantItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // pending: 풀기 액션과 새 목록 반영이 끝날 때까지 참 — 그동안만 단추를 막는다(busy 는 "푸는 중…" 글자에만)
  const [pending, start] = useTransition();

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

  if (items.length === 0) {
    return (
      <div className="rounded-card bg-white px-6 py-12 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <Ban aria-hidden className="size-6" />
        </span>
        <p className="mt-4 text-title-3 font-bold text-slate-900">차단한 지원자가 없어요</p>
        <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">지원자 이력서 맨 아래 &lsquo;차단하기&rsquo;로 막을 수 있어요.</p>
      </div>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-slate-100 rounded-card bg-white px-5 sm:px-6">
        {items.map((it) => (
          <li key={it.applicantUserId} className="flex min-h-16 items-center gap-3 py-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <UserRound aria-hidden className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{it.name}</span>
              <span className="block text-body-3 font-medium text-slate-600">{kstDate(it.blockedAt)} 차단</span>
            </span>
            <button
              type="button"
              onClick={() => unblock(it.applicantUserId)}
              disabled={pending}
              className="flex h-11 shrink-0 items-center rounded-xl border border-slate-300 bg-white px-4 text-body-2 font-semibold text-slate-800 disabled:opacity-50"
            >
              {busy === it.applicantUserId ? "푸는 중…" : "차단 풀기"}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-body-2 font-semibold break-keep text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
