"use client";
import { useState, useTransition } from "react";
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
    <div className="mt-4">
      <div className="flex gap-2">
        {OPTIONS.map((o) => (
          <button key={o.key} type="button" disabled={pending}
            aria-pressed={status === o.key}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await setApplicantStatusAction(applicationId, jobId, o.key);
                if (!r.ok) setError(r.error ?? "바꾸지 못했어요.");
              })
            }
            className={cn("rounded-lg border px-3 py-1.5 text-body-3 font-semibold",
              status === o.key ? "border-baro-blue-600 bg-baro-blue-50 text-baro-blue-600" : "border-slate-200 text-slate-700")}>
            {o.label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-body-3 text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
