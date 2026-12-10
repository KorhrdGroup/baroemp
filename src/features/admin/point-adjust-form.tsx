"use client";

import { useRef, useState, useTransition } from "react";
import { adjustPointsAction } from "@/app/admin/points/actions";
import { POINT_NAME, POINT_UNIT, formatPoints } from "@/lib/points/labels";
import { cn } from "@/lib/utils";

/** 한 번의 지급 · 차감을 가리키는 번호. 같은 번호로 두 번 보내도 DB 가 한 번만 처리한다. */
function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // 아주 오래된 브라우저용(관리자 화면이라 거의 안 쓰임).
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.floor(Math.random() * 16) >> (Number(c) / 4))).toString(16),
  );
}

/**
 * 관리자 > 포인트 관리 > 회원 상세의 직접 지급 · 차감 폼(이사님 요청 20번).
 * - 사유는 꼭 적어야 한다(빈칸이면 버튼이 눌리지 않는다).
 * - 차감은 지금 잔액까지만 된다(넘으면 DB 가 거절).
 * - 처리 중에는 버튼을 막고, 혹시 두 번 보내져도 요청 번호가 같아 한 번만 처리된다.
 */
export function PointAdjustForm({ userId, balance, verified }: { userId: string; balance: number; verified: boolean }) {
  const [kind, setKind] = useState<"grant" | "deduct">("grant");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);
  // 번호를 만든 때의 입력(종류 · 금액 · 사유). 응답을 못 받은 뒤 입력을 고쳐 다시 누르면 새 요청으로 본다
  // (같은 번호로 보내면 고친 금액이 "이미 처리됨"으로 조용히 무시된다).
  const requestFor = useRef<string | null>(null);

  const value = Number(amount.replace(/[^0-9]/g, ""));
  const memoText = memo.trim();
  const canSubmit = !pending && value > 0 && memoText.length > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (kind === "deduct" && value > balance) {
      setMessage({ tone: "error", text: `잔액(${formatPoints(balance)})보다 많이 차감할 수 없습니다.` });
      return;
    }
    const ok = window.confirm(
      `${formatPoints(value)}를 ${kind === "grant" ? "지급" : "차감"}할까요?\n사유: ${memoText}\n\n처리한 관리자와 시각이 기록에 남습니다.`,
    );
    if (!ok) return;
    const signature = `${kind}|${value}|${memoText}`;
    if (!requestId.current || requestFor.current !== signature) {
      requestId.current = newRequestId();
      requestFor.current = signature;
    }
    const id = requestId.current;
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await adjustPointsAction({ userId, kind, amount: value, memo: memoText, requestId: id });
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        // 다음 처리는 새 번호로.
        requestId.current = null;
        setAmount("");
        setMemo("");
        setMessage({
          tone: "ok",
          text: res.duplicate
            ? `앞서 보낸 같은 요청(${formatPoints(value)} ${kind === "grant" ? "지급" : "차감"})이 이미 처리됐습니다. 지금 잔액 ${formatPoints(res.balance)}`
            : `${kind === "grant" ? "지급" : "차감"}했습니다. 지금 잔액 ${formatPoints(res.balance)}`,
        });
      } catch {
        // 응답만 못 받았을 수 있다 → 번호를 그대로 두어 다시 눌러도 두 번 처리되지 않게 한다.
        setMessage({ tone: "error", text: "처리 결과를 받지 못했습니다. 내역을 확인한 뒤 다시 눌러주세요." });
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body-2 font-bold text-slate-900">직접 지급 · 차감</h3>
        <div className="flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200" role="radiogroup" aria-label="지급 또는 차감">
          {(["grant", "deduct"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "rounded-md px-3 py-1 text-label-1 font-semibold",
                kind === k ? (k === "grant" ? "bg-brand-blue-400 text-white" : "bg-rose-500 text-white") : "text-slate-500",
              )}
            >
              {k === "grant" ? "지급" : "차감"}
            </button>
          ))}
        </div>
      </div>

      {kind === "grant" && !verified && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-label-2 text-amber-800">
          아직 휴대폰 인증 전인 회원입니다. 관리자 지급은 인증과 상관없이 바로 들어갑니다.
        </p>
      )}

      <label className="block">
        <span className="text-label-2 font-semibold text-slate-600">금액 (P)</span>
        <input
          inputMode="numeric"
          value={amount}
          onChange={(e) => {
            const digits = e.target.value.replace(/[^0-9]/g, "").slice(0, 8);
            setAmount(digits ? Number(digits).toLocaleString("ko-KR") : "");
          }}
          placeholder={kind === "grant" ? "예: 5,000" : `최대 ${balance.toLocaleString("ko-KR")}`}
          className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-label-1 tabular-nums"
        />
      </label>

      <label className="block">
        <span className="text-label-2 font-semibold text-slate-600">
          사유 <span className="text-rose-500">(필수)</span>
        </span>
        <textarea
          value={memo}
          onChange={(e) => setMemo(e.target.value.slice(0, 200))}
          rows={2}
          placeholder={kind === "grant" ? "예: 이벤트 당첨, 적립 누락 보상" : "예: 부정 적립 회수, 잘못 지급한 포인트 회수"}
          className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-label-1"
        />
        <span className="text-label-2 text-slate-400">
          관리자 화면에만 보입니다. 회원 화면에는 &quot;{POINT_NAME} {kind === "grant" ? "지급" : "차감"}&quot;으로만 보여요.
          {kind === "grant" && ` 앱에서 알림을 켠 회원이면 지급할 때 "${POINT_NAME} ○${POINT_UNIT}가 들어왔어요" 알림이 가요(사유는 알림에 안 나가요).`}
        </span>
      </label>

      <button
        type="submit"
        disabled={!canSubmit}
        className={cn(
          "h-9 w-full rounded-md text-label-1 font-semibold text-white disabled:opacity-40",
          kind === "grant" ? "bg-brand-blue-400" : "bg-rose-500",
        )}
      >
        {pending ? "처리하는 중..." : kind === "grant" ? "지급하기" : "차감하기"}
      </button>

      {message && (
        <p role="status" className={cn("text-label-1", message.tone === "ok" ? "text-emerald-700" : "text-red-600")}>
          {message.text}
        </p>
      )}
    </form>
  );
}
