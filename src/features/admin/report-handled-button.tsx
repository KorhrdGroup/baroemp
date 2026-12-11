"use client";

import { useState, useTransition } from "react";
import { markReportHandledAction } from "./report-admin-actions";

/** 관리자 > 신고 확인 한 줄의 "처리했어요" — 확인 · 조치를 마친 뒤 누른다 */
export function ReportHandledButton({ kind, id }: { kind: string; id: string }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMessage(null);
            const r = await markReportHandledAction(kind, id);
            if (r.message) setMessage(r.message);
          })
        }
        className="h-8 rounded-md bg-slate-800 px-3 text-label-1 font-semibold whitespace-nowrap text-white disabled:opacity-50"
      >
        {pending ? "처리 중…" : "처리했어요"}
      </button>
      {message && <span className="text-label-2 text-slate-500">{message}</span>}
    </div>
  );
}
