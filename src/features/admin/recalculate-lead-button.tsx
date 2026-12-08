"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { recalculateLeadScoreAction } from "@/app/admin/actions";

export function RecalculateLeadButton({ userId }: { userId: string }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        className="bg-brand-blue-400 hover:bg-brand-blue-600"
        disabled={pending}
        onClick={() => {
          startTransition(async () => {
            const result = await recalculateLeadScoreAction(userId);
            setMessage(`다시 계산했습니다: ${result.grade}등급 · ${result.score}점`);
          });
        }}
      >
        {pending ? "계산 중..." : "상담 가능성 점수 다시 계산"}
      </Button>
      {message && <p className="text-label-2 text-slate-500">{message}</p>}
    </div>
  );
}
