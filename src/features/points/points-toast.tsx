"use client";

import { useEffect, useState } from "react";
import { Coins } from "lucide-react";

/*
  포인트가 쌓였을 때 화면 아래에 잠깐 뜨는 알림(웹 · 앱 공통).
  어디서든 announcePoints(500, "일자리 지원") 을 부르면 사이트 레이아웃의 <PointsToast /> 가 보여 준다.
  앱(아이폰 · 안드로이드)에서는 짧은 진동도 준다(지원하는 기기만).
*/

export const POINTS_EARNED_EVENT = "baro:points-earned";
const EVENT = POINTS_EARNED_EVENT;
/** 자동 출석 알림 이름. 앱 홈 출석 카드가 이 이름으로 출석을 알아듣는다(app-home-parts.tsx) */
export const CHECK_IN_LABEL = "오늘 출석";

export function announcePoints(amount: number, label: string) {
  if (typeof window === "undefined" || !(amount > 0)) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { amount, label } }));
}

export function PointsToast() {
  const [toast, setToast] = useState<{ amount: number; label: string; key: number } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onEarned = (e: Event) => {
      const { amount, label } = (e as CustomEvent<{ amount: number; label: string }>).detail;
      setToast({ amount, label, key: Date.now() });
      try {
        navigator.vibrate?.(30);
      } catch {
        /* 진동 미지원 */
      }
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 2800);
    };
    window.addEventListener(EVENT, onEarned);
    return () => {
      window.removeEventListener(EVENT, onEarned);
      clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;
  return (
    <div
      key={toast.key}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 lg:bottom-10"
    >
      <div className="flex items-center gap-2 rounded-full bg-slate-900/90 px-4 py-2.5 text-body-3 font-semibold text-white shadow-lg">
        <Coins className="size-5 text-amber-300" aria-hidden />
        <span>{toast.label}</span>
        <span className="text-amber-300">+{toast.amount.toLocaleString("ko-KR")}P</span>
      </div>
    </div>
  );
}
