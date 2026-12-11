"use client";

import { useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import { AI_REPORT_DETAIL_MAX, AI_REPORT_REASONS, type AiReportFeature, type AiReportReason } from "@/lib/ai/report";

/*
  AI 결과 신고(12/11 스토어 검수: 구글 플레이 "AI 생성 콘텐츠" 정책 — 앱을 떠나지 않고 그 자리에서 불쾌한 AI 결과를 신고할 수 있어야 한다).
  AI 결과 바로 아래에 작은 회색 "AI 결과 신고" 단추 → 누르면 그 자리에서 펼쳐지는 칸(시트 위에 시트를 겹치지 않으려고 펼침으로 했다):
  사유 넷 중 하나 + 적고 싶은 말(선택) + [신고하기]. 보내면 "신고를 받았어요" 로 바뀐다.
  신고할 때 그 AI 결과 글(excerpt)을 함께 보내 운영자가 무엇이 문제였는지 본다.
*/
export function AiReportBox({ feature, excerpt, className }: { feature: AiReportFeature; excerpt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AiReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (done) {
    return (
      <p role="status" className={cn("text-body-3 break-keep text-slate-600", className)}>
        신고를 받았어요. 담당자가 확인하고, 같은 일이 생기지 않게 고칠게요.
      </p>
    );
  }

  if (!open) {
    return (
      <div className={cn("flex justify-end", className)}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center gap-1 px-1 text-body-3 font-medium text-slate-500 underline underline-offset-4"
        >
          <Flag className="size-4" aria-hidden />
          AI 결과 신고
        </button>
      </div>
    );
  }

  const send = () => {
    if (!reason) {
      setError("신고 사유를 골라 주세요.");
      return;
    }
    setError(null);
    start(async () => {
      // 서버 액션이 아니라 일반 요청으로 보낸다 — 화면의 다른 작업(이력서 저장 등)을 기다리지 않고 바로 나가게(api/ai-report 설명)
      try {
        const res = await fetch("/api/ai-report", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ feature, reason, detail, excerpt }),
        });
        const r = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (r?.ok) setDone(true);
        else setError(r?.error ?? "잠시 문제가 생겼어요. 다시 시도해 주세요.");
      } catch {
        setError("인터넷 연결을 확인하고 다시 시도해 주세요.");
      }
    });
  };

  return (
    <div className={cn("rounded-xl border border-slate-200 bg-white p-4", className)}>
      <p className="text-body-1 font-semibold text-slate-900">AI 결과 신고</p>
      <p className="mt-1 text-body-3 break-keep text-slate-600">AI가 만든 글에 문제가 있으면 알려 주세요. 담당자가 확인해요.</p>
      <div role="radiogroup" aria-label="신고 사유" className="mt-3 space-y-1">
        {(Object.keys(AI_REPORT_REASONS) as AiReportReason[]).map((key) => {
          const on = reason === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setReason(key)}
              className="flex min-h-11 w-full items-center gap-2.5 text-left text-body-2 text-slate-800"
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                  on ? "border-baro-blue" : "border-slate-300",
                )}
              >
                {on && <span className="size-2.5 rounded-full bg-baro-blue" />}
              </span>
              {AI_REPORT_REASONS[key]}
            </button>
          );
        })}
      </div>
      <label className="mt-2 block text-body-3 text-slate-600">
        더 알려 주실 말(선택)
        <textarea
          value={detail}
          onChange={(e) => setDetail(e.target.value.slice(0, AI_REPORT_DETAIL_MAX))}
          rows={2}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-body-2 text-slate-900"
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-body-3 text-baro-danger">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={pending}
          className="flex h-12 flex-1 items-center justify-center rounded-xl bg-slate-100 text-body-2 font-semibold text-slate-800"
        >
          닫기
        </button>
        <button
          type="button"
          onClick={send}
          disabled={pending}
          className="flex h-12 flex-[2] items-center justify-center rounded-xl bg-slate-800 text-body-2 font-semibold text-white disabled:bg-slate-300"
        >
          {pending ? "보내는 중…" : "신고하기"}
        </button>
      </div>
    </div>
  );
}
