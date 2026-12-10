"use client";
import { useState, useTransition } from "react";
import { cancelApplyAction } from "./apply-actions";

export function CancelApplyButton({ jobId }: { jobId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
    <button type="button" disabled={pending} className="mt-1 min-h-11 w-full text-body-2 font-semibold text-slate-500 underline underline-offset-2 disabled:opacity-50"
      onClick={() => confirm("지원을 취소할까요? 사장님 화면에서 바로 사라지고 보낸 이력서도 지워져요.") && start(async () => setError((await cancelApplyAction(jobId)).error ?? null))}>
      지원 취소
    </button>
    {error && <p role="alert" className="mt-1 text-center text-body-3 font-semibold text-rose-600">{error}</p>}
    </>
  );
}
