"use client";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { setApplicantStatusAction } from "./applicant-actions";

const OPTIONS = [
  { key: "contacted", label: "연락함" },
  { key: "hired", label: "합격" },
  { key: "rejected", label: "불합격" },
] as const;

export function ApplicantStatusButtons({ applicationId, jobId, status }: { applicationId: string; jobId: string; status: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3">
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => {
          const on = status === o.key;
          return (
            <button key={o.key} type="button" disabled={pending}
              aria-pressed={on}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await setApplicantStatusAction(applicationId, jobId, o.key);
                  if (!r.ok) setError(r.error ?? "바꾸지 못했어요.");
                })
              }
              className={cn("flex h-12 items-center justify-center gap-1.5 rounded-xl text-body-1 font-semibold transition-colors disabled:opacity-60",
                on ? "bg-baro-blue text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}>
              {on && <Check aria-hidden className="size-4" />}
              {o.label}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-body-3 text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
