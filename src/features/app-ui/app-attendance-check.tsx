"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { checkInAction } from "@/features/points/points-actions";
import { checkedInHereToday, markCheckedInHere } from "@/features/points/points-checkin";
import { announcePoints, CHECK_IN_LABEL } from "@/features/points/points-toast";
import { cn } from "@/lib/utils";
import { usePointsEarned } from "./app-home-parts";

/*
  출석 체크 화면의 "오늘 출석하기" 단추(확정안 attendance.tsx). 누름 · 적립 알림은 홈 출석 카드(AttendCard)와 같다.
  출석하면(여기서 누르든, 앱을 열 때 자동 출석(points-checkin)이든) 화면 데이터를 새로 받아 도장 · 달력이 바로 바뀐다.
  값은 서버가 준 것이 기준이다 — 이 단추가 혼자 "완료"로 정하는 것은 적립 알림을 받았을 때뿐이다.
*/
export function AttendanceCheckButton({ userId, checkedToday, amount }: { userId: string; checkedToday: boolean; amount: number }) {
  const router = useRouter();
  const [justChecked, setJustChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  usePointsEarned((_, label) => {
    if (label !== CHECK_IN_LABEL) return;
    setJustChecked(true);
    router.refresh();
  });
  // 뒤로 가기로 돌아와 옛 화면(출석 전)이 보이는데 이 기기에선 오늘 출석이 끝났다면 새로 받는다
  useEffect(() => {
    if (!checkedToday && checkedInHereToday(userId)) router.refresh();
  }, [checkedToday, userId, router]);

  const checked = checkedToday || justChecked;
  const p = `${amount.toLocaleString("ko-KR")}P`;
  return (
    <button
      type="button"
      disabled={checked || busy}
      aria-busy={busy}
      onClick={() => {
        setBusy(true);
        checkInAction()
          .then(({ granted }) => {
            if (granted > 0) {
              markCheckedInHere(userId);
              announcePoints(granted, CHECK_IN_LABEL);
            } else router.refresh();
          })
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
      className={cn(
        "mt-5 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-100 disabled:font-medium disabled:text-slate-500",
        busy && "opacity-60",
      )}
    >
      {checked ? "오늘 출석 완료 · 내일 또 만나요" : busy ? "출석하는 중…" : `오늘 출석하기 · ${p}`}
    </button>
  );
}
