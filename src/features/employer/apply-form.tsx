"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { submitApplyAction, type ApplyState } from "./apply-actions";

/** 완성도가 이보다 낮으면 고르기 전에 "채우고 보내면 더 잘 봐요" 안내(지원을 막지는 않는다) */
const LOW_COMPLETENESS = 50;

/**
 * 동의 문구(directApplyConsentText, 줄마다 "제목: 내용")를 제목 · 내용 짝으로 나눠 보여 준다.
 * 문구 자체는 그대로(동의 기록의 판 DIRECT_APPLY_CONSENT_VERSION 이 가리키는 글과 같아야 해서) 모양만 바꾼다.
 * 전에는 <pre> 로 그려 고정폭 글꼴 때문에 한글이 띄엄띄엄 넓게 보였다(12/10 실기기).
 */
function consentRows(text: string): { label?: string; body: string }[] {
  return text.split("\n").map((line) => {
    const i = line.indexOf(": ");
    return i > 0 && i <= 10 ? { label: line.slice(0, i), body: line.slice(i + 2) } : { body: line };
  });
}

export function ApplyForm({
  jobId,
  resumes,
  defaultResumeId,
  canAddResume = true,
  consentText,
}: {
  jobId: string;
  resumes: { id: string; title: string; updatedAt: string; completeness: number }[];
  /** 처음 골라 둘 이력서(이력서 고치기에서 "이 이력서로 지원하기"로 왔으면 그것) */
  defaultResumeId?: string;
  /** 이력서 개수 상한(MAX_RESUMES_PER_USER)이면 false — 새 이력서 링크 대신 안내 */
  canAddResume?: boolean;
  consentText: string;
}) {
  const [state, action, pending] = useActionState<ApplyState, FormData>(submitApplyAction, {});
  const initialPick = defaultResumeId ?? resumes[0]?.id;
  // 동그라미는 브라우저가 쥔다(defaultChecked). picked 는 강조 · 완성도 안내용.
  // React 19 는 액션이 끝나면 오류여도 form.reset() 으로 처음 고른 것으로 되돌리므로 onReset 에서 같이 되돌린다
  // (안 그러면 화면은 B 를 강조하는데 실제로는 A 가 보내졌다, 12/10 Opus 리뷰)
  const [picked, setPicked] = useState(initialPick);
  const pickedResume = resumes.find((r) => r.id === picked);
  const rows = consentRows(consentText);
  return (
    <form action={action} onReset={() => setPicked(initialPick)} className="space-y-6">
      <input type="hidden" name="jobId" value={jobId} />
      <fieldset className="space-y-2 rounded-card bg-white p-5">
        <legend className="mb-2 text-body-1 font-bold text-slate-900">보낼 이력서</legend>
        {resumes.map((r) => (
          <label
            key={r.id}
            className={cn(
              "flex items-center gap-3 rounded-xl border p-4",
              picked === r.id ? "border-baro-blue bg-baro-blue-50" : "border-slate-200",
            )}
          >
            <input
              type="radio"
              name="resumeId"
              value={r.id}
              defaultChecked={r.id === initialPick}
              onChange={() => setPicked(r.id)}
              required
              className="size-5 shrink-0 accent-baro-blue"
            />
            <span className="min-w-0">
              <span className="block truncate text-body-2 font-semibold text-slate-900">{r.title}</span>
              <span className="block text-body-3 text-slate-600">완성도 {r.completeness}% · {r.updatedAt.slice(0, 10)} 수정</span>
            </span>
          </label>
        ))}
        {pickedResume && pickedResume.completeness < LOW_COMPLETENESS && (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-body-3 font-medium break-keep text-amber-800">
            고른 이력서의 완성도가 {pickedResume.completeness}%예요. 경력 · 자기소개를 채워 보내면 사장님이 더 잘 봐요.{" "}
            <Link href={`/resume/${pickedResume.id}/edit`} className="font-semibold underline underline-offset-2">
              이력서 채우러 가기
            </Link>
          </p>
        )}
        {canAddResume ? (
          <Link href={`/resume/new?job=${jobId}`} className="flex min-h-11 items-center text-body-3 font-semibold text-baro-blue-600">
            + 이 공고용 새 이력서 쓰기
          </Link>
        ) : (
          <p className="py-2 text-body-3 break-keep text-slate-600">이력서는 10개까지 둘 수 있어요. 새로 쓰려면 이력서 탭에서 하나를 지워 주세요.</p>
        )}
      </fieldset>
      <div className="rounded-card bg-white p-5">
        <p className="text-body-1 font-bold text-slate-900">개인정보 제3자 제공 동의 (필수)</p>
        <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4">
          <dl className="space-y-3">
            {rows.filter((row) => row.label).map((row) => (
              <div key={row.label}>
                <dt className="text-body-3 font-semibold text-slate-900">{row.label}</dt>
                <dd className="mt-0.5 text-body-3 break-keep text-slate-700">{row.body}</dd>
              </div>
            ))}
          </dl>
          {rows.filter((row) => !row.label).map((row) => (
            <p key={row.body} className="text-body-3 font-medium break-keep text-slate-700">
              {row.body}
            </p>
          ))}
        </div>
        <label className="mt-4 flex min-h-11 items-center gap-3 text-body-2 font-semibold text-slate-900">
          <input type="checkbox" name="consent" required className="size-5 shrink-0 accent-baro-blue" />
          위 내용에 동의해요
        </label>
      </div>
      {state.error && <p role="alert" className="text-body-3 font-semibold text-rose-600">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-14 w-full rounded-xl text-body-1 font-semibold">
        {pending ? "보내는 중…" : "이 이력서로 지원하기"}
      </Button>
    </form>
  );
}
