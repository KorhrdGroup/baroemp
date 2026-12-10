"use client";
import { useState, useTransition } from "react";
import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { setApplicantStatusAction } from "./applicant-actions";

const OPTIONS = [
  { key: "contacted", label: "연락함" },
  { key: "hired", label: "합격" },
  { key: "rejected", label: "불합격" },
] as const;

/**
 * 지원 결과 단추(정책 5, 12/10).
 * - 연락함: 다시 누르면 열람으로 되돌린다.
 * - 합격 · 불합격: 재확인 창을 거치고, 정한 뒤에는 바꿀 수 없다(단추 잠금).
 */
export function ApplicantStatusButtons({ applicationId, jobId, status }: { applicationId: string; jobId: string; status: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const decided = status === "hired" || status === "rejected";
  return (
    <div className="mt-3">
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => {
          const on = status === o.key;
          const next = on && o.key === "contacted" ? "viewed" : o.key;
          return (
            <button key={o.key} type="button" disabled={pending || decided}
              aria-pressed={on}
              onClick={() => {
                if (on && o.key !== "contacted") return;
                if ((o.key === "hired" || o.key === "rejected") &&
                  !confirm(`${o.label}으로 알릴까요? 지원자에게 바로 보이고, 한 번 정하면 바꿀 수 없어요.`)) return;
                start(async () => {
                  setError(null);
                  const r = await setApplicantStatusAction(applicationId, jobId, next);
                  if (!r.ok) setError(r.error ?? "바꾸지 못했어요.");
                });
              }}
              className={cn("flex h-12 items-center justify-center gap-1.5 rounded-xl text-body-1 font-semibold transition-colors",
                on ? "bg-baro-blue text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                decided && !on && "opacity-50", pending && "opacity-60")}>
              {on && (decided ? <Lock aria-hidden className="size-4" /> : <Check aria-hidden className="size-4" />)}
              {o.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-body-3 font-medium break-keep text-slate-500">
        {decided ? "결과를 알렸어요. 합격 · 불합격은 바꿀 수 없어요." : status === "contacted" ? "연락함을 다시 누르면 열람으로 되돌려요." : "합격 · 불합격은 한 번 정하면 바꿀 수 없어요."}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-body-3 text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
