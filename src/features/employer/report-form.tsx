"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { REPORT_REASONS } from "@/lib/employer/constants";
import { reportJobAction, type ReportState } from "./report-actions";

export function ReportForm({ jobId }: { jobId: string }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportJobAction, {});
  if (state.done) {
    return (
      <div className="rounded-card bg-white p-6 text-body-2 text-slate-700">
        신고가 접수됐어요. 확인 뒤 조치할게요.
        <Link href={`/jobs/${jobId}`} className="mt-4 block font-semibold text-baro-blue-600">공고로 돌아가기 ›</Link>
      </div>
    );
  }
  return (
    <form key={state.nonce ?? 0} action={action} className="space-y-4 rounded-card bg-white p-6">
      <input type="hidden" name="jobId" value={jobId} />
      {Object.entries(REPORT_REASONS).map(([key, label]) => (
        <label key={key} className="flex items-center gap-2 text-body-2 text-slate-800">
          <input type="radio" name="reason" value={key} required defaultChecked={state.values?.reason === key} /> {label}
        </label>
      ))}
      <Textarea name="detail" rows={4} maxLength={500} placeholder="자세한 내용(선택)" defaultValue={state.values?.detail ?? ""} />
      {state.error && <p role="alert" className="text-body-3 font-semibold text-rose-600">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl">신고하기</Button>
    </form>
  );
}
