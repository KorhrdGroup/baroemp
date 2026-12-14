"use client";

import { useState, useTransition } from "react";
import { Check, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { sendAssessmentResultKakaoAction } from "./assessment-kakao-actions";

/*
  "카카오톡으로 결과 받기"(알림톡 UP_0030, 12-14). 결과 화면이 본인 결과 · 번호가 있을 때만 그린다(phoneTail).
  보내면 "보냈어요"로 바뀌고 다시 누르지 않게 한다(서버도 한 시간 3번 · 하루 5번으로 막는다).
*/
const REASON_TEXT: Record<string, string> = {
  "no-phone": "인증한 휴대폰 번호가 없어 보낼 수 없어요.",
  "too-many": "잠시 뒤에 다시 받아 주세요. 너무 자주 요청했어요.",
  "not-found": "결과를 찾지 못했어요.",
  failed: "보내지 못했어요. 잠시 뒤 다시 눌러 주세요.",
};

export function AssessmentKakaoButton({
  sessionId,
  occupationId,
  phoneTail,
  className,
}: {
  sessionId: string;
  occupationId?: string;
  phoneTail: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 한도에 걸리면 더 누르지 못하게(누를 때마다 기록이 쌓여 막힌 시간이 길어진다, Opus 리뷰)
  const [blocked, setBlocked] = useState(false);

  const send = () => {
    if (pending || sent || blocked) return;
    setError(null);
    start(async () => {
      try {
        const res = await sendAssessmentResultKakaoAction(sessionId, occupationId);
        if (res.ok) setSent(res.phoneTail);
        else {
          setError(REASON_TEXT[res.reason] ?? REASON_TEXT.failed);
          if (res.reason !== "failed") setBlocked(true);
        }
      } catch {
        setError(REASON_TEXT.failed);
      }
    });
  };

  return (
    <div className={className}>
      <button
        type="button"
        onClick={send}
        disabled={pending || Boolean(sent) || blocked}
        className={cn(
          "flex h-12 w-full items-center justify-center gap-2 rounded-xl text-body-2 font-semibold",
          sent ? "bg-slate-100 text-slate-600" : "bg-[#FEE500] text-[#191919]",
          pending && "opacity-60",
        )}
      >
        {sent ? <Check className="size-5" aria-hidden /> : <MessageCircle className="size-5" aria-hidden />}
        {sent ? "카카오톡으로 보냈어요" : pending ? "보내는 중…" : "카카오톡으로 결과 받기"}
      </button>
      <p role={error ? "alert" : "status"} className={cn("mt-1.5 text-center text-body-3 break-keep", error ? "text-red-600" : "text-slate-500")}>
        {error ?? (sent ? `끝자리 ${sent} 번호로 보냈어요. 카카오톡이 안 되면 문자로 가요.` : `끝자리 ${phoneTail} 번호의 카카오톡으로 보내 드려요.`)}
      </p>
    </div>
  );
}
