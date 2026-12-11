"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import { APPLICANT_REPORT_REASONS, type ApplicantReportReason } from "@/lib/employer/constants";
import { blockApplicantAction, reportApplicantAction } from "@/features/employer/applicant-safety-actions";
import { BossConfirm } from "./app-boss-parts";

/*
  사장님 지원자 칸 맨 아래 "지원자 신고 · 차단하기"(12/11 스토어 검수: 애플 1.2 · 구글 플레이 UGC — 구직자 쪽 "거짓 공고 신고 · 차단"과 짝).
  - 신고: 그 자리에서 펼쳐 사유 넷 중 하나 + 적고 싶은 말(선택) + "이 지원자 차단도 하기"(기본 켬). 보내면 운영자에게 바로 알림.
  - 차단: 한 번 더 묻고(BossConfirm), 차단하면 이 사람의 지원이 목록에서 사라지고 사장님 공고에 다시 지원할 수 없다.
    더보기 › 차단한 지원자에서 풀 수 있다.
  차단되면 화면 데이터를 새로 읽어(router.refresh) 그 지원자 줄이 목록에서 빠진다.
  웹 사장님 보드 지원자 화면도 같은 칸을 쓴다(12/11) — 차단 풀 곳만 unblockWhere 로 바꿔 알린다.
*/
export function BossApplicantSafety({
  applicationId,
  name,
  unblockWhere = "더보기 › 차단한 지원자",
}: {
  applicationId: string;
  name: string;
  /** 차단을 풀 수 있는 곳(앱: 더보기 › 차단한 지원자, 웹: 사장님 보드 › 차단한 지원자) */
  unblockWhere?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "report" | "block" | "reported">("idle");
  const [reason, setReason] = useState<ApplicantReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const sendReport = () => {
    if (!reason) {
      setError("신고 사유를 골라 주세요.");
      return;
    }
    setError(null);
    start(async () => {
      const r = await reportApplicantAction({ applicationId, reason, detail, alsoBlock });
      if (!r.ok) {
        setError(r.error ?? "신고하지 못했어요.");
        return;
      }
      if (alsoBlock) router.refresh();
      else setMode("reported");
    });
  };

  const block = () =>
    start(async () => {
      setError(null);
      const r = await blockApplicantAction(applicationId);
      if (!r.ok) {
        setError(r.error ?? "차단하지 못했어요.");
        return;
      }
      router.refresh();
    });

  if (mode === "reported") {
    return (
      <p role="status" className="mt-5 text-body-2 break-keep text-slate-600">
        신고를 받았어요. 담당자가 24시간 안에 확인해요.
      </p>
    );
  }

  return (
    <div className="mt-5 border-t border-slate-200 pt-1">
      {mode === "idle" && (
        <p className="flex items-center justify-center gap-5">
          <button
            type="button"
            onClick={() => setMode("report")}
            className="inline-flex min-h-11 items-center gap-1 text-body-2 font-medium text-slate-500 underline underline-offset-4"
          >
            <Flag className="size-4" aria-hidden />
            지원자 신고
          </button>
          <button
            type="button"
            onClick={() => setMode("block")}
            className="inline-flex min-h-11 items-center gap-1 text-body-2 font-medium text-slate-500 underline underline-offset-4"
          >
            <Ban className="size-4" aria-hidden />
            차단하기
          </button>
        </p>
      )}

      {mode === "block" && (
        <div className="mt-3">
          <BossConfirm
            tone="white"
            title={`${name}님을 차단할까요?`}
            desc={`이 지원자의 지원이 목록에서 사라지고, 사장님 공고에 다시 지원할 수 없어요. ${unblockWhere}에서 풀 수 있어요.`}
            confirmLabel="차단하기"
            busy={pending}
            onCancel={() => {
              setMode("idle");
              setError(null);
            }}
            onConfirm={block}
          />
        </div>
      )}

      {mode === "report" && (
        <div className="mt-3 rounded-xl bg-white p-4">
          <p className="text-body-1 font-semibold text-slate-900">지원자 신고</p>
          <p className="mt-1 text-body-2 break-keep text-slate-600">담당자가 24시간 안에 확인하고, 이용 규칙에 맞게 조치해요.</p>
          <div role="radiogroup" aria-label="신고 사유" className="mt-3 space-y-1">
            {(Object.keys(APPLICANT_REPORT_REASONS) as ApplicantReportReason[]).map((key) => {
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
                    className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border-2", on ? "border-baro-blue" : "border-slate-300")}
                  >
                    {on && <span className="size-2.5 rounded-full bg-baro-blue" />}
                  </span>
                  {APPLICANT_REPORT_REASONS[key]}
                </button>
              );
            })}
          </div>
          <label className="mt-2 block text-body-3 text-slate-600">
            더 알려 주실 말(선택)
            <textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value.slice(0, 500))}
              rows={2}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-body-2 text-slate-900"
            />
          </label>
          <label className="mt-2 flex min-h-11 items-center gap-2.5 text-body-2 text-slate-800">
            <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="size-5 shrink-0 accent-baro-blue" />
            이 지원자 차단도 하기
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMode("idle");
                setError(null);
              }}
              disabled={pending}
              className="h-12 rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800"
            >
              닫기
            </button>
            <button
              type="button"
              onClick={sendReport}
              disabled={pending}
              className="h-12 rounded-xl bg-slate-800 text-body-1 font-semibold text-white disabled:bg-slate-300"
            >
              {pending ? "보내는 중…" : "신고하기"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-body-2 font-semibold break-keep text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
