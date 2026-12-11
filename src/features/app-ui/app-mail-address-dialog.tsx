"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";

/*
  이력서 "내 메일로 보내기" 받을 메일 적기 → 확인 번호(12-11). 가입 메일이 없는(카카오 · 휴대폰 · 애플) 회원,
  또는 다른 메일로 받고 싶은 회원이 쓴다. 번호를 맞게 넣으면 계정에 남고(app_metadata.mail_email) onDone 으로 그 메일을 돌려준다.
  서버: app/api/resume/mail-address/start · confirm (services/mail-address.service).
*/

type Step = { kind: "email" } | { kind: "code"; email: string };

const START_ERRORS: Record<string, string> = {
  "bad-email": "메일 주소를 다시 확인해 주세요. 예) hong@naver.com",
  "too-many": "확인 번호를 여러 번 보냈어요. 잠시 뒤 다시 해 주세요.",
  login: "로그인이 풀렸어요. 다시 로그인한 뒤 해 주세요.",
};
const CONFIRM_ERRORS: Record<string, string> = {
  wrong: "번호가 맞지 않아요. 메일에 온 6자리 숫자를 다시 넣어 주세요.",
  expired: "번호 시간이 지났어요. 번호 다시 받기를 눌러 주세요.",
  "too-many": "여러 번 틀렸어요. 번호 다시 받기를 눌러 주세요.",
  login: "로그인이 풀렸어요. 다시 로그인한 뒤 해 주세요.",
};

async function post(url: string, body: unknown): Promise<{ ok: boolean; email?: string; reason?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return await res.json();
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export function AppMailAddressDialog({
  current,
  suggest,
  onDone,
  onClose,
}: {
  current?: string | null;
  /** 미리 채울 주소(이메일 가입 회원의 로그인 메일) */
  suggest?: string | null;
  onDone: (email: string) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState(current ? "" : (suggest ?? ""));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (to: string) => {
    setBusy(true);
    setError(null);
    const res = await post("/api/resume/mail-address/start", { email: to });
    setBusy(false);
    if (res.ok && res.email) {
      setStep({ kind: "code", email: res.email });
      setCode("");
    } else setError(START_ERRORS[res.reason ?? ""] ?? "지금은 확인 번호를 보낼 수 없어요. 잠시 뒤 다시 해 주세요.");
  };

  const confirm = async () => {
    if (step.kind !== "code") return;
    setBusy(true);
    setError(null);
    const res = await post("/api/resume/mail-address/confirm", { code });
    setBusy(false);
    if (res.ok && res.email) onDone(res.email);
    else setError(CONFIRM_ERRORS[res.reason ?? ""] ?? "확인하지 못했어요. 잠시 뒤 다시 해 주세요.");
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="mail-address-title" className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-md rounded-t-card bg-white px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-card">
        <div className="flex items-start justify-between gap-3">
          <h2 id="mail-address-title" className="text-title-3 font-bold text-slate-900">
            {step.kind === "email" ? "이력서를 받을 메일을 적어 주세요" : "메일로 온 번호를 넣어 주세요"}
          </h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mt-1 -mr-1 flex size-10 shrink-0 items-center justify-center text-slate-500">
            <X className="size-6" aria-hidden />
          </button>
        </div>

        {step.kind === "email" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (email.trim()) void send(email.trim());
            }}
          >
            <p className="mt-2 text-body-2 break-keep text-slate-600">
              {current ? (
                <>
                  지금은 <span className="font-semibold wrap-anywhere text-slate-900">{current}</span> 로 보내요. 다른 메일로 받으려면 적어 주세요.
                </>
              ) : (
                "본인 메일인지 확인하려고 6자리 번호를 보내 드려요."
              )}
            </p>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="예) hong@naver.com"
              aria-label="받을 메일 주소"
              className="mt-4 h-14 w-full rounded-xl border border-slate-300 px-4 text-body-1 text-slate-900 outline-none focus:border-baro-blue"
            />
            {error && <p className="mt-2 text-body-2 text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || !email.trim()}
              className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
            >
              {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
              확인 번호 받기
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) void confirm();
            }}
          >
            <p className="mt-2 text-body-2 break-keep text-slate-600">
              <span className="font-semibold wrap-anywhere text-slate-900">{step.email}</span> 로 번호를 보냈어요. 메일이 안 보이면 스팸함도 봐 주세요. 10분 안에 넣어 주세요.
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6자리 숫자"
              aria-label="확인 번호"
              className="mt-4 h-14 w-full rounded-xl border border-slate-300 px-4 text-center text-title-3 tracking-[0.3em] text-slate-900 outline-none focus:border-baro-blue"
            />
            {error && <p className="mt-2 text-body-2 text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
            >
              {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
              확인하고 이력서 보내기
            </button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => void send(step.email)} className="h-12 rounded-xl text-body-2 font-medium text-slate-700">
                번호 다시 받기
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep({ kind: "email" });
                  setError(null);
                }}
                className="h-12 rounded-xl text-body-2 font-medium text-slate-700"
              >
                메일 다시 적기
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
