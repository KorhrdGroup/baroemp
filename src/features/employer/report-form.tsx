"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { REPORT_REASONS } from "@/lib/employer/constants";
import { reportJobAction, type ReportState } from "./report-actions";
import { BlockEmployerButton } from "./block-employer-button";

export function ReportForm({ jobId, inApp = false }: { jobId: string; inApp?: boolean }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportJobAction, {});
  if (state.done) {
    return (
      <div className="rounded-card bg-white p-6 text-body-2 text-slate-700">
        신고가 접수됐어요. 24시간 안에 확인하고 조치할게요.
        {/* 신고 뒤 차단 제안(설계 4-2): 확인을 기다리는 동안 이 사장님 공고를 안 보이게 할 수 있다. */}
        {/* 누름 영역 44px 이상(스토어 검수 12/11) */}
        <p className="mt-4 rounded-xl bg-slate-50 px-4 pt-4 pb-1 text-body-3 break-keep text-slate-700">
          이 사장님의 공고를 더 보고 싶지 않다면
          <BlockEmployerButton jobId={jobId} inApp={inApp} label="이 사장님 공고 안 보기" className="flex min-h-11 items-center text-body-2 font-semibold text-baro-blue-600" />
        </p>
        <Link href={`/jobs/${jobId}`} className="mt-2 flex min-h-11 items-center font-semibold text-baro-blue-600">공고로 돌아가기 ›</Link>
      </div>
    );
  }
  return (
    <form key={state.nonce ?? 0} action={action} className="space-y-4 rounded-card bg-white p-6">
      <input type="hidden" name="jobId" value={jobId} />
      {Object.entries(REPORT_REASONS).map(([key, label]) => (
        <label key={key} className="flex min-h-11 items-center gap-2.5 text-body-2 text-slate-800">
          <input type="radio" name="reason" value={key} required defaultChecked={state.values?.reason === key} className="size-5 shrink-0 accent-baro-blue" /> {label}
        </label>
      ))}
      <Textarea name="detail" rows={4} maxLength={500} placeholder="자세한 내용(선택)" defaultValue={state.values?.detail ?? ""} />
      {state.error && <p role="alert" className="text-body-3 font-semibold text-rose-600">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl">신고하기</Button>
    </form>
  );
}
