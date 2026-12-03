"use client";

import { useState, useTransition } from "react";
import { updateConsultationStatusAction } from "@/app/admin/consultations/actions";
import { NativeSelect } from "@/components/ui/native-select";
import { CONSULTATION_STATUSES, CONSULTATION_STATUS_LABELS } from "@/lib/consultation/constants";

/** 상담 신청 한 건의 처리 상태. 바꾸면 바로 저장하고, 실패하면 원래 값으로 되돌린다. */
export function ConsultationStatusSelect({ id, status }: { id: string; status: string }) {
  const [value, setValue] = useState(status);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-2">
      <NativeSelect
        aria-label="처리 상태"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const prev = value;
          setValue(next);
          setFailed(false);
          startTransition(async () => {
            const res = await updateConsultationStatusAction(id, next).catch(() => ({ ok: false }));
            if (!res.ok) {
              setValue(prev);
              setFailed(true);
            }
          });
        }}
        className={`h-9 w-auto rounded-lg pl-3 pr-9 text-label-1 md:text-label-1 ${value === "new" ? "border-atomic-blue-300 bg-atomic-blue-50 font-semibold text-atomic-blue-700" : "border-slate-300 bg-white text-slate-700"}`}
      >
        {CONSULTATION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {CONSULTATION_STATUS_LABELS[s]}
          </option>
        ))}
      </NativeSelect>
      {failed ? <span className="text-label-2 text-red-600">저장 실패</span> : null}
    </div>
  );
}
