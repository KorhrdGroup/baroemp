"use client";

import { useEffect, useState } from "react";
import { POINTS_EARNED_EVENT } from "@/features/points/points-toast";

/*
  앱의 포인트 적립 알림(확정안 toast.tsx PointToastHost 모양, 12/8). 웹은 그대로 points-toast.tsx 의 알약 모양.
  어디서 쌓이든 announcePoints(금액, 사유) 가 보내는 같은 알림을 받아, 아래 탭 바로 위에 카드로 떠올랐다가 2.6초 뒤 사라진다.
  P 동전 · 사유 한 줄 · "N 교육포인트 적립되었습니다". 아래 고정 단추가 있는 화면(.ah-detail)은 그 위로 올린다(globals.css --ah-toast-bottom).
  화면 읽기 프로그램이 읽도록 role="status" 자리는 늘 두고, 안의 글만 바꾼다. (site)/layout 이 앱일 때 하나만 둔다.
*/
const SHOW_MS = 2600;

export function AppPointsToast() {
  const [shown, setShown] = useState<{ amount: number; label: string; n: number } | null>(null);

  useEffect(() => {
    let n = 0;
    const onEarned = (e: Event) => {
      const { amount, label } = (e as CustomEvent<{ amount: number; label: string }>).detail;
      setShown({ amount, label, n: ++n });
      try {
        navigator.vibrate?.(30);
      } catch {
        /* 진동 미지원 */
      }
    };
    window.addEventListener(POINTS_EARNED_EVENT, onEarned);
    return () => window.removeEventListener(POINTS_EARNED_EVENT, onEarned);
  }, []);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--ah-toast-bottom,5.25rem)+env(safe-area-inset-bottom))] z-[60] flex justify-center px-5"
    >
      {shown && (
        <p key={shown.n} className="ah-toast flex w-full max-w-md items-center gap-3 rounded-2xl bg-slate-900/95 px-4 py-3.5 shadow-lg">
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-baro-blue text-body-2 font-semibold text-white"
          >
            P
          </span>
          <span className="min-w-0">
            <span className="block text-body-3 text-slate-300">{shown.label}</span>
            <span className="block text-body-1 font-semibold text-white">
              {shown.amount.toLocaleString("ko-KR")} 교육포인트 적립되었습니다
            </span>
          </span>
        </p>
      )}
    </div>
  );
}
