"use client";

import { useEffect } from "react";
import { checkInAction } from "./points-actions";
import { announcePoints } from "./points-toast";

/*
  출석 자동 처리(웹 · 앱 공통). 로그인한 회원이 그날 처음 들어오거나, 앱을 다시 화면에 띄울 때 한 번 부른다.
  실제 지급 여부(로그인 · 휴대폰 인증 · 오늘 이미 출석)는 서버(DB 함수)가 정한다. 여기서는 같은 날 반복 호출만 줄인다.
*/

const KEY = "baro_checkin_day:";
const KST = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });

function today(): string {
  return KST.format(new Date());
}

/** userId: 로그인한 회원(없으면 아무것도 안 함). 저장 키를 회원별로 나눠 같은 기기의 다른 회원 출석을 막지 않는다. */
export function PointsCheckIn({ userId }: { userId: string | null }) {
  useEffect(() => {
    if (!userId) return;
    const key = KEY + userId;
    let running = false;
    const run = () => {
      if (running || document.visibilityState !== "visible") return;
      let last: string | null = null;
      let checkedUnverified: string | null = null;
      try {
        last = localStorage.getItem(key);
        checkedUnverified = sessionStorage.getItem(key);
      } catch {
        /* 저장소 막힘 */
      }
      // 미인증 회원은 오늘을 남기지 않아(아래) 웹에서 탭을 오갈 때마다 서버를 부르게 된다.
      // 같은 탭 · 같은 날에는 한 번만 확인한다(인증하면 인증 직후 서버가 출석을 넣어 주므로 빠지는 출석은 없다).
      if (last === today() || checkedUnverified === today()) return;
      running = true;
      checkInAction()
        .then(({ granted, verified }) => {
          // 미인증이면 오늘을 기록하지 않는다 — 오늘 인증하면 인증 직후 서버가 출석을 넣고, 다음 방문도 다시 확인한다.
          try {
            if (verified) localStorage.setItem(key, today());
            else sessionStorage.setItem(key, today());
          } catch {
            /* 저장소 막힘 */
          }
          if (granted > 0) announcePoints(granted, "오늘 출석");
        })
        .catch(() => undefined)
        .finally(() => {
          running = false;
        });
    };
    run();
    // 앱은 꺼지지 않고 뒤로 갔다가 다시 열리므로, 다시 보일 때마다 날짜가 바뀌었는지 본다.
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, [userId]);

  return null;
}
