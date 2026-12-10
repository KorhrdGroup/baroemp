"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { blockEmployerOfJobAction, unblockEmployerAction } from "./block-actions";

/**
 * "이 사장님 공고 안 보기"(설계 4-2). 누르면 재확인 뒤 차단하고 화면을 새로 그린다(상세가 "차단한 사장님 공고예요"로 바뀜).
 * 글자 단추라 신고 링크 옆에 나란히 둔다. 푸는 곳 안내는 앱(마이 › 설정)과 웹(내 정보)이 달라 inApp 으로 나눈다.
 */
export function BlockEmployerButton({
  jobId,
  className,
  label = "이 사장님 공고 안 보기",
  inApp = false,
}: {
  jobId: string;
  className?: string;
  label?: string;
  inApp?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <span role="status" className="font-semibold text-slate-700">
        이 사장님 공고를 안 보이게 했어요
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-center">
      <button
        type="button"
        disabled={pending}
        className={cn("font-semibold text-slate-500 underline disabled:opacity-50", className)}
        onClick={() => {
          const where = inApp ? "마이 › 설정 › 차단한 사장님" : "내 정보 › 차단한 사장님";
          if (!confirm(`이 사장님이 올린 공고를 모두 안 보이게 할까요? ${where}에서 언제든 풀 수 있어요.`)) return;
          start(async () => {
            setError(null);
            const r = await blockEmployerOfJobAction(jobId);
            if (!r.ok) setError(r.error ?? "차단하지 못했어요.");
            else {
              setDone(true);
              router.refresh();
            }
          });
        }}
      >
        {pending ? "차단하는 중…" : label}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-body-3 font-semibold text-rose-600">
          {error}
        </span>
      )}
    </span>
  );
}

/** 차단 풀기 단추. 공고 상세(jobId) · 관리 화면(businessId) 둘 다 쓴다. */
export function UnblockEmployerButton({
  jobId,
  businessId,
  className,
  label = "차단 풀기",
}: {
  jobId?: string;
  businessId?: string;
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        className={cn("font-semibold text-baro-blue-600 disabled:opacity-50", className)}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await unblockEmployerAction({ jobId, businessId });
            if (!r.ok) setError(r.error ?? "풀지 못했어요.");
            else router.refresh();
          })
        }
      >
        {pending ? "푸는 중…" : label}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-body-3 font-semibold text-rose-600">
          {error}
        </span>
      )}
    </span>
  );
}
