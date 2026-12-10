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

/**
 * 서버 액션이 적립한 뒤 다른 화면으로 redirect 할 때(바로 지원하기 → 공고 상세) 금액을 주소(?pts=)로 넘긴다.
 * 그 화면에 이걸 두면 한 번 알리고 주소에서 pts 를 지운다(새로고침 · 뒤로 가기로 또 뜨지 않게).
 * 금액은 화면 알림일 뿐이라 주소를 손으로 바꿔도 포인트는 바뀌지 않는다(적립은 서버에서 끝났다).
 */
export function AnnouncePointsFromUrl({ label }: { label: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    const pts = Number(url.searchParams.get("pts"));
    if (!url.searchParams.has("pts")) return;
    url.searchParams.delete("pts");
    // 첫 인자를 null 로: Next 내부 표시가 든 history.state 를 넘기면 Next 가 기억한 주소는 옛것 그대로라
    // 새로고침 · 지원 취소 뒤 주소가 ?applied=1&pts= 로 되돌아와 시트가 다시 떴다(12/10 Opus 리뷰, upsell-view 와 같은 방식)
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    if (Number.isInteger(pts) && pts > 0 && pts <= 100_000) announcePoints(pts, label);
  }, [label]);
  return null;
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
