"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendPointPhoneCodeAction, verifyPointPhoneAction } from "./points-actions";
import { announcePoints } from "./points-toast";
import { POINT_NAME, POINT_NAME_SUBJ, POINT_NAME_TOPIC } from "@/lib/points/labels";

/**
 * "휴대폰 인증하고 교육포인트 받기" 카드(웹 · 앱 공통).
 * 번호 입력 → 문자 인증번호 6자리 → 인증되면 가입 축하 + 이미 한 활동 포인트를 한꺼번에 받는다.
 * 인증번호 칸은 아이폰 문자 자동 채우기(one-time-code)를 켠다 — 중장년 회원이 가장 많이 막히는 곳.
 */
export function PointPhoneVerify({
  pending,
  defaultPhone = "",
  purpose = "points",
  onVerified,
}: {
  pending: number;
  defaultPhone?: string;
  /** 인증되면 부른다. 주면 화면을 새로 불러오지 않는다(사업자 등록처럼 같은 화면에서 다음 칸으로 넘어갈 때). */
  onVerified?: () => void;
  /** employer: 사장님 보드 사업자 등록 전 인증(포인트 안내 없이 인증만 보여 준다). 인증 기록은 같은 곳(point_phones)에 남는다. */
  purpose?: "points" | "employer";
}) {
  const forEmployer = purpose === "employer";
  const router = useRouter();
  const [phone, setPhone] = useState(defaultPhone);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [busy, startTransition] = useTransition();

  const send = () => {
    setMessage(null);
    startTransition(async () => {
      const res = await sendPointPhoneCodeAction({ phone });
      if (res.ok) {
        setSent(true);
        setMessage({ tone: "info", text: "인증번호를 보냈어요. 3분 안에 입력해주세요." });
      } else {
        setMessage({ tone: "error", text: res.error ?? "인증번호를 보내지 못했어요." });
      }
    });
  };

  const verify = () => {
    setMessage(null);
    startTransition(async () => {
      const res = await verifyPointPhoneAction({ phone, code });
      if (res.ok) {
        if (forEmployer) {
          // 인증되면 화면을 새로 그려 사업자 등록 칸으로 넘어간다(그 사이 멈춘 것처럼 보이지 않게 안내).
          setMessage({ tone: "info", text: "인증됐어요. 사업자 등록으로 넘어가요." });
        } else if ((res.granted ?? 0) > 0) {
          announcePoints(res.granted ?? 0, "휴대폰 인증 완료");
        } else {
          // 같은 번호로 이미 가입 혜택을 받은 경우(탈퇴 후 재가입).
          setMessage({ tone: "info", text: `인증됐어요. 이 번호로는 이미 시작 혜택을 받아서 이번엔 적립된 ${POINT_NAME_SUBJ} 없어요.` });
        }
        if (onVerified) onVerified();
        else router.refresh();
      } else {
        setMessage({ tone: "error", text: res.error ?? "인증에 실패했어요." });
      }
    });
  };

  return (
    <section className="rounded-2xl bg-white p-5 lg:p-6" aria-labelledby="point-verify-title">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue-600">
          <ShieldCheck className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="point-verify-title" className="text-title-3 font-bold text-slate-900">
            {forEmployer ? "휴대폰 인증" : <>휴대폰 인증하고 {POINT_NAME} 받기</>}
          </h2>
          <p className="mt-1 text-body-2 text-slate-600">
            {forEmployer ? "사장님 보드는 휴대폰 인증을 마친 회원만 쓸 수 있어요. 인증하면 바로 사업자 등록으로 넘어가요." : <>{POINT_NAME_TOPIC} 휴대폰 인증을 마친 분께만 쌓여요.</>}
            {!forEmployer && pending > 0 && (
              <>
                {" "}
                지금 인증하면 <b className="text-baro-blue-600">{pending.toLocaleString("ko-KR")}P</b>를 바로 받아요.
              </>
            )}
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        <label className="block">
          <span className="text-body-3 font-semibold text-slate-700">휴대전화번호</span>
          <div className="mt-1.5 flex gap-2">
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={13}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="010-0000-0000"
              className="h-13 flex-1 rounded-xl border-slate-300 text-body-1"
            />
            <Button
              type="button"
              onClick={send}
              disabled={busy || phone.replace(/\D/g, "").length < 10}
              className="h-13 shrink-0 rounded-xl px-4 text-body-2 font-semibold"
              variant={sent ? "outline" : "default"}
            >
              {sent ? "다시 받기" : "인증번호 받기"}
            </Button>
          </div>
        </label>

        {sent && (
          <label className="block">
            <span className="text-body-3 font-semibold text-slate-700">인증번호 6자리</span>
            <div className="mt-1.5 flex gap-2">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="h-13 flex-1 rounded-xl border-slate-300 text-body-1 tracking-[0.3em]"
              />
              <Button
                type="button"
                onClick={verify}
                disabled={busy || code.length !== 6}
                className="h-13 shrink-0 rounded-xl px-5 text-body-2 font-semibold"
              >
                인증하기
              </Button>
            </div>
          </label>
        )}

        {message && (
          <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "text-body-3 text-red-600" : "text-body-3 text-slate-600"}>
            {message.text}
          </p>
        )}
        <p className="text-label-1 text-slate-500">
          {forEmployer
            ? "한 계정에 번호 하나만 인증할 수 있어요. 인증한 번호로 새 지원자 알림 문자를 보내 드려요."
            : <>한 계정에 번호 하나만 인증할 수 있어요. 인증한 번호는 {POINT_NAME} 적립과 부정 사용 방지에만 써요.</>}
        </p>
      </div>
    </section>
  );
}
