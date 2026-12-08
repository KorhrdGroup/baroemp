"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/*
  앱 하위 화면 머리(확정안 detail.tsx BackButton + 각 화면 header, 12/8 3차): 위로 밀어도 남는 "← 마이" 줄.
  찜 · 지원 · 최근 본 · 설정 · 내 정보 · 출석 · 교육포인트 · 고객센터가 쓴다. 이 화면들에서는 앱 위쪽 줄(AppTopBar)이 상태바 자리만 비우고,
  이 머리가 그 자리를 같은 색으로 덮는다(-mt · pt 상태바 높이, 앱 마이 머리와 같은 방식).
  뒤로: 앞 화면이 있으면 돌아가고, 알림 · 바깥 링크로 바로 들어와 없으면 fallback 으로.
*/
export function AppScreenHeader({
  label = "뒤로",
  fallback = "/mypage",
  white = false,
  children,
}: {
  /** 화살표 옆 글자(확정안: 돌아갈 화면 이름 "마이") */
  label?: string;
  fallback?: string;
  /** 흰 머리(탭 줄을 붙이는 찜 · 지원 · 최근 본 목록). 기본은 바탕과 같은 연회색 */
  white?: boolean;
  /** 머리 아래에 함께 붙는 줄(탭 등) */
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <header
      className={cn("sticky top-0 z-30 -mt-[env(safe-area-inset-top)] pt-[env(safe-area-inset-top)]", white ? "bg-white" : "bg-baro-field")}
    >
      <div className="flex h-14 items-center">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
          aria-label={label === "뒤로" ? "뒤로" : `뒤로, ${label}`}
          className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800"
        >
          <ChevronLeft className="size-6" aria-hidden />
          {label}
        </button>
      </div>
      {children}
    </header>
  );
}
