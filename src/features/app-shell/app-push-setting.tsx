"use client";

import { useEffect, useState } from "react";
import { getPushPermission, isPushAvailable, requestPushPermission, syncPushToken } from "./app-push";

/**
 * 마이페이지 > 내 정보의 "앱 알림" 칸. 앱 안에서만 보인다(웹 브라우저에는 그리지 않는다).
 * 온보딩에서 "나중에 할게요"를 누른 사람이 여기서 다시 켤 수 있다. 이미 거절했으면 아이폰 · 안드로이드 모두
 * 허용 창이 다시 뜨지 않으므로 휴대폰 설정에서 켜라고 안내한다.
 */
export function AppPushSetting() {
  const [state, setState] = useState<"hidden" | "granted" | "denied" | "prompt" | "busy">("hidden");

  useEffect(() => {
    if (!isPushAvailable()) return;
    let alive = true;
    void getPushPermission().then((p) => {
      if (!alive) return;
      if (p === "granted") {
        setState("granted");
        void syncPushToken();
      } else if (p === "denied") setState("denied");
      else if (p) setState("prompt");
    });
    return () => {
      alive = false;
    };
  }, []);

  if (state === "hidden") return null;

  const turnOn = async () => {
    setState("busy");
    const p = await requestPushPermission();
    setState(p === "granted" ? "granted" : p === "denied" ? "denied" : "prompt");
  };

  return (
    <div className="flex items-center gap-4 rounded-card bg-white p-6 sm:px-8">
      <div className="min-w-0 flex-1">
        <p className="text-body-1 font-semibold text-slate-900">앱 알림</p>
        <p className="mt-0.5 text-body-2 font-medium break-keep text-slate-600">
          {state === "granted"
            ? "맞춤 공고 · 지원 마감 소식을 알림으로 받고 있어요."
            : state === "denied"
              ? "알림이 꺼져 있어요. 휴대폰 설정 > 알림 > 한평생 바로취업에서 켤 수 있어요."
              : "맞춤 공고 · 지원 마감 소식을 알림으로 받아 보세요."}
        </p>
      </div>
      {(state === "prompt" || state === "busy") && (
        <button
          type="button"
          onClick={turnOn}
          disabled={state === "busy"}
          className="h-11 shrink-0 rounded-xl bg-baro-blue px-4 text-body-2 font-semibold text-white disabled:opacity-60"
        >
          알림 켜기
        </button>
      )}
      {state === "granted" && <span className="shrink-0 text-body-2 font-semibold text-baro-blue">켜짐</span>}
    </div>
  );
}
