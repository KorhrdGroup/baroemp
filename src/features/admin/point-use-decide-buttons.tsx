"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decidePointUseAction, resendPointUseToOfficeAction } from "@/app/admin/points/actions";
import { formatPoints } from "@/lib/points/labels";
import { cn } from "@/lib/utils";

/**
 * 관리자 > 포인트 관리 > 사용 신청 한 줄의 단추(12/9, DB 0115).
 * - 사용 처리: 상담에서 할인에 썼을 때. 잠근 포인트는 그대로 빠진 채 끝난다.
 * - 취소: 상담이 안 됐거나 회원이 그만둘 때. 잠근 포인트를 원래 적립 줄로 되돌린다(원래 소멸일 그대로).
 * 둘 다 한 번 더 묻고, 처리 중엔 단추를 막는다. 혹시 두 번 가도 DB 가 처리 전일 때만 바꾼다.
 */
export function PointUseDecideButtons({ requestId, amount, memberName }: { requestId: string; amount: number; memberName: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const decide = (decision: "used" | "cancelled") => {
    const ok = window.confirm(
      decision === "used"
        ? `${memberName}님 ${formatPoints(amount)} 사용 처리할까요?\n잠근 포인트가 그대로 빠진 채 끝납니다.`
        : `${memberName}님 ${formatPoints(amount)} 신청을 취소할까요?\n잠근 포인트를 회원에게 되돌립니다(원래 소멸일 그대로).`,
    );
    if (!ok) return;
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await decidePointUseAction({ requestId, decision });
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        setMessage({ tone: "ok", text: res.duplicate ? "이미 처리된 신청입니다." : decision === "used" ? "사용 처리했습니다." : "취소하고 되돌렸습니다." });
        router.refresh();
      } catch {
        setMessage({ tone: "error", text: "처리 결과를 받지 못했습니다. 새로고침해 상태를 확인해 주세요." });
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={pending}
          onClick={() => decide("used")}
          className="h-8 rounded-md bg-brand-blue-400 px-3 text-label-1 font-semibold whitespace-nowrap text-white disabled:opacity-40"
        >
          사용 처리
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => decide("cancelled")}
          className="h-8 rounded-md bg-white px-3 text-label-1 font-semibold whitespace-nowrap text-rose-600 ring-1 ring-rose-200 disabled:opacity-40"
        >
          취소(되돌림)
        </button>
      </div>
      {message && (
        <p role="status" className={cn("text-label-2", message.tone === "ok" ? "text-emerald-700" : "text-red-600")}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/**
 * 사용 신청 한 줄의 "오피스" 표시(12/9): 한평생 오피스 학점은행제 문의 DB 로 보냈는지. 못 보냈으면 이유와 "다시 보내기".
 * 학점은행제(credit)만 보낸다 — 자격증은 오피스가 아직 받지 않아 표시하지 않는다.
 */
export function PointUseOfficeStatus({
  requestId,
  status,
  sentAt,
  cancelSentAt,
  error,
}: {
  requestId: string;
  status: "requested" | "used" | "cancelled" | "expired";
  sentAt: string | null;
  cancelSentAt: string | null;
  error: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  // 보낼 일이 남았는지: 처리 전인데 아직 안 보냄 → 보내기 / 취소했는데 오피스에 들어가 있고 취소를 아직 못 알림 → 취소 알리기
  const kind: "send" | "cancel" | null =
    status === "requested" && !sentAt ? "send" : status === "cancelled" && (sentAt || error) && !cancelSentAt ? "cancel" : null;
  if (!kind) {
    if (!sentAt) return null;
    return (
      <span className="mt-0.5 block text-label-2 text-emerald-700">
        {status === "cancelled" ? (cancelSentAt ? "오피스에도 취소 알림" : "오피스 문의 DB에 들어감") : "오피스 문의 DB에 들어감"}
      </span>
    );
  }
  const resend = () => {
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await resendPointUseToOfficeAction({ requestId, kind });
        if (!res.ok) setMessage(res.error);
        router.refresh();
      } catch {
        setMessage("결과를 받지 못했습니다. 새로고침해 확인해 주세요.");
      }
    });
  };
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-label-2">
      <span className="text-red-600">
        {kind === "cancel" ? "오피스에 취소 못 알림" : "오피스"} {error ? `· ${error}` : kind === "cancel" ? "" : "보내는 중"}
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={resend}
        className="rounded px-1.5 py-0.5 font-semibold text-brand-blue-500 ring-1 ring-slate-200 disabled:opacity-40"
      >
        {kind === "cancel" ? "취소 알리기" : "다시 보내기"}
      </button>
      {message && <span role="status" className="basis-full text-red-600">{message}</span>}
    </span>
  );
}
