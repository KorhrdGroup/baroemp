"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { closeEmployerJobAction, reopenEmployerJobAction } from "./employer-actions";

export function EmployerJobRowActions({ jobId, isOpen, canReopen }: { jobId: string; isOpen: boolean; canReopen: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState("");
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 text-body-3 font-semibold">
      <Link href={`/jobs/${jobId}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700">공고 보기</Link>
      {isOpen && <Link href={`/employer/jobs/${jobId}/edit`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700">수정</Link>}
      {isOpen ? (
        <button type="button" disabled={pending} className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700"
          onClick={() => confirm("이 공고를 마감할까요?") && start(async () => setError((await closeEmployerJobAction(jobId)).error ?? null))}>마감하기</button>
      ) : canReopen ? (
        <span className="flex items-center gap-2 text-slate-700">
          <label className="flex items-center gap-2">마감일
            <input type="date" value={date} disabled={pending} className="rounded border border-slate-200 px-2 py-1"
              onChange={(e) => setDate(e.target.value)} />
          </label>
          <button type="button" disabled={pending || !date} className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 disabled:opacity-50"
            onClick={() => start(async () => setError((await reopenEmployerJobAction(jobId, date)).error ?? null))}>다시 올리기</button>
        </span>
      ) : null}
      {error && <p className="w-full text-rose-600">{error}</p>}
    </div>
  );
}
