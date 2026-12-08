"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { submitApplyAction, type ApplyState } from "./apply-actions";

export function ApplyForm({
  jobId,
  resumes,
  consentText,
}: {
  jobId: string;
  resumes: { id: string; title: string; updatedAt: string; completeness: number }[];
  consentText: string;
}) {
  const [state, action, pending] = useActionState<ApplyState, FormData>(submitApplyAction, {});
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="jobId" value={jobId} />
      <fieldset className="space-y-2 rounded-card bg-white p-5">
        <legend className="mb-2 text-body-1 font-bold text-slate-900">보낼 이력서</legend>
        {resumes.map((r, i) => (
          <label key={r.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
            <input type="radio" name="resumeId" value={r.id} defaultChecked={i === 0} required />
            <span className="min-w-0">
              <span className="block truncate text-body-2 font-semibold text-slate-900">{r.title}</span>
              <span className="block text-body-3 text-slate-600">완성도 {r.completeness}% · {r.updatedAt.slice(0, 10)} 수정</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="rounded-card bg-white p-5">
        <p className="text-body-1 font-bold text-slate-900">개인정보 제3자 제공 동의 (필수)</p>
        <pre className="mt-2 text-body-3 font-medium whitespace-pre-wrap text-slate-700">{consentText}</pre>
        <label className="mt-3 flex items-center gap-2 text-body-2 font-semibold text-slate-900">
          <input type="checkbox" name="consent" required /> 위 내용에 동의해요
        </label>
      </div>
      {state.error && <p role="alert" className="text-body-3 font-semibold text-rose-600">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl text-body-1 font-semibold">
        {pending ? "보내는 중…" : "이 이력서로 지원하기"}
      </Button>
    </form>
  );
}
