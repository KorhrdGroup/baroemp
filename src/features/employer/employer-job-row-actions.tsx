"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Eye, Pencil, RotateCcw, Square } from "lucide-react";
import { closeEmployerJobAction, reopenEmployerJobAction } from "./employer-actions";

/* 카드 아랫줄: 얇은 선 아래 글자 단추. 지원자 칸(파랑)보다 눈에 덜 띄게 회색 글자로 둔다. */
const ACTION = "flex h-11 items-center gap-1.5 px-3 text-body-3 font-semibold text-slate-700 disabled:opacity-50";

export function EmployerJobRowActions({
  jobId,
  isOpen,
  canReopen,
  pending: pendingReview = false,
}: {
  jobId: string;
  isOpen: boolean;
  canReopen: boolean;
  /** 확인 대기 공고: 고치기 · 마감은 되고, 다시 올리기는 없다. */
  pending?: boolean;
}) {
  const live = isOpen || pendingReview;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const [date, setDate] = useState("");
  return (
    <div className="border-t border-slate-100 px-2 sm:px-3">
      <div className="flex flex-wrap items-center">
        <Link href={`/jobs/${jobId}`} className={ACTION}>
          <Eye aria-hidden className="size-4 text-slate-500" />
          공고 보기
        </Link>
        {live && (
          <Link href={`/employer/jobs/${jobId}/edit`} className={ACTION}>
            <Pencil aria-hidden className="size-4 text-slate-500" />
            수정
          </Link>
        )}
        {live ? (
          <button
            type="button"
            disabled={pending}
            className={ACTION}
            onClick={() => confirm("이 공고를 마감할까요? 마감하면 더 이상 지원을 받지 않아요.") && start(async () => setError((await closeEmployerJobAction(jobId)).error ?? null))}
          >
            <Square aria-hidden className="size-3.5 text-slate-500" />
            {pending ? "마감하는 중…" : "마감하기"}
          </button>
        ) : canReopen && !reopening ? (
          <button type="button" className={ACTION} onClick={() => setReopening(true)}>
            <RotateCcw aria-hidden className="size-4 text-slate-500" />
            다시 올리기
          </button>
        ) : null}
      </div>
      {/* 다시 올리기는 새 마감일이 있어야 해서, 누르면 그 자리에 날짜 칸을 펼친다. */}
      {!live && canReopen && reopening && (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-4">
          <label className="flex items-center gap-2 text-body-3 font-semibold text-slate-700">
            새 마감일
            <input
              type="date"
              value={date}
              disabled={pending}
              className="h-10 rounded-lg border border-slate-300 px-2.5 text-body-3 font-medium text-slate-900"
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={pending || !date}
            className="h-10 rounded-lg bg-baro-blue px-4 text-body-3 font-semibold text-white disabled:opacity-50"
            onClick={() => start(async () => setError((await reopenEmployerJobAction(jobId, date)).error ?? null))}
          >
            {pending ? "올리는 중…" : "다시 올리기"}
          </button>
          <button type="button" disabled={pending} className="h-10 px-2 text-body-3 font-semibold text-slate-600" onClick={() => setReopening(false)}>
            취소
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="px-3 pb-3 text-body-3 font-semibold text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
