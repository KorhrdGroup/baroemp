"use client";

import { useState, useTransition } from "react";
import { setBusinessBlockedAction, setJobHiddenAction, type AdminActionResult } from "./employer-admin-actions";

export function EmployerAdminButtons({
  jobId,
  hidden,
  hiddenReason,
  businessId,
  blocked,
  ownerWithdrawn,
}: {
  jobId: string;
  hidden: boolean;
  hiddenReason: string | null;
  businessId: string | null;
  blocked: boolean;
  ownerWithdrawn: boolean;
}) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function run(task: () => Promise<AdminActionResult>) {
    setMessage(null);
    start(async () => {
      try {
        const result = await task();
        setMessage(result.message ?? null);
      } catch {
        setMessage("처리하지 못했어요. 잠시 후 다시 시도해 주세요.");
      }
    });
  }

  // 사업자가 차단 중이거나 사장님이 탈퇴한 글은 여기서 되살리지 않는다(차단 풀기로만 되살아난다).
  const canUnhide = !(hidden && (blocked || ownerWithdrawn || hiddenReason === "owner_withdrawn"));
  const showJobButton = !hidden || canUnhide;
  // 확인 대기(게시 전 거르기에 걸림): 승인 = 숨김 풀기(바로 게시), 반려 = 관리자 숨김으로 내리기.
  const pendingReview = hiddenReason === "pending_review";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {pendingReview && !blocked && !ownerWithdrawn && (
        <>
          <button
            type="button"
            disabled={pending}
            className="rounded border border-sky-600 bg-sky-600 px-2 py-1 text-xs text-white"
            onClick={() => {
              if (confirm("이 공고를 승인할까요? 바로 게시돼요.")) run(() => setJobHiddenAction(jobId, false));
            }}
          >
            승인(게시)
          </button>
          <button
            type="button"
            disabled={pending}
            className="rounded border px-2 py-1 text-xs"
            onClick={() => {
              if (confirm("이 공고를 반려할까요? 관리자 숨김으로 바뀌어 사장님이 고쳐도 다시 게시되지 않아요.")) {
                run(() => setJobHiddenAction(jobId, true));
              }
            }}
          >
            반려(내리기)
          </button>
        </>
      )}
      {showJobButton && !pendingReview && (
        <button
          type="button"
          disabled={pending}
          className="rounded border px-2 py-1 text-xs"
          onClick={() => run(() => setJobHiddenAction(jobId, !hidden))}
        >
          {hidden ? "다시 보이기" : "내리기"}
        </button>
      )}
      {businessId && (
        <button
          type="button"
          disabled={pending}
          className="rounded border px-2 py-1 text-xs text-rose-600"
          onClick={() => {
            if (confirm(blocked ? "차단을 풀까요?" : "이 사업자의 글을 모두 숨기고 새 글을 막을까요?")) {
              run(() => setBusinessBlockedAction(businessId, !blocked));
            }
          }}
        >
          {blocked ? "차단 풀기" : "사업자 차단"}
        </button>
      )}
      {message && (
        <span role="status" className="text-xs text-rose-600">
          {message}
        </span>
      )}
    </div>
  );
}
