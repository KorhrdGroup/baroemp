"use client";

import { useEffect, useRef, useState } from "react";
import { BellRing, Smartphone, X } from "lucide-react";
import {
  PUSH_PERMISSION_EVENT,
  getPushPermission,
  isPushAvailable,
  requestPushPermission,
  syncPushToken,
} from "./app-push";

export type PushState = "hidden" | "granted" | "denied" | "prompt" | "busy";

/**
 * 지금 허용 상태. 앱이 아니면 "hidden".
 * 처음 그릴 때 한 번, 허용 창에 답한 뒤(온보딩 포함), 앱이 다시 앞으로 올 때(휴대폰 설정에서 켜고 돌아온 경우) 다시 읽는다.
 * 토큰은 앱을 켤 때 런처가 보낸다. 여기서는 꺼져 있다가 켜진 것을 본 때만 보낸다.
 * 앱 마이의 "휴대폰 알림" 미니 스위치(app-ui/app-my-parts.tsx)도 같은 상태를 쓴다.
 */
export function usePushState() {
  const [state, setState] = useState<PushState>("hidden");
  const last = useRef<PushState>("hidden");
  // 허용 창이 떠 있는 동안에는 다시 읽은 값으로 "busy"를 덮어쓰지 않는다(단추가 다시 눌려 창이 겹치지 않게).
  const asking = useRef(false);

  useEffect(() => {
    if (!isPushAvailable()) return;
    let alive = true;
    /** sync: 꺼져 있다가 켜진 것을 보면 토큰을 보낼지. 허용 창 이벤트로 읽을 때는 requestPushPermission 이 이미 보내므로 false. */
    const read = (sync: boolean) => {
      void getPushPermission().then((p) => {
        if (!alive || !p || asking.current) return;
        const next: PushState = p === "granted" ? "granted" : p === "denied" ? "denied" : "prompt";
        if (sync && next === "granted" && (last.current === "prompt" || last.current === "denied")) void syncPushToken();
        last.current = next;
        setState(next);
      });
    };
    const onAnswered = () => read(false);
    const onBack = () => {
      if (document.visibilityState === "visible") read(true);
    };
    read(false);
    window.addEventListener(PUSH_PERMISSION_EVENT, onAnswered);
    // 휴대폰 설정에서 켜고 돌아온 경우. 안드로이드 웹뷰는 visibilitychange 가 안 올 때가 있어 Capacitor 의 resume 도 듣는다.
    document.addEventListener("visibilitychange", onBack);
    document.addEventListener("resume", onBack);
    return () => {
      alive = false;
      window.removeEventListener(PUSH_PERMISSION_EVENT, onAnswered);
      document.removeEventListener("visibilitychange", onBack);
      document.removeEventListener("resume", onBack);
    };
  }, []);

  /** 허용 창을 띄운다. 결과 상태를 돌려준다(허용 창 이벤트로 다른 칸도 다시 읽는다). */
  const turnOn = async (): Promise<PushState> => {
    asking.current = true;
    setState("busy");
    const p = await requestPushPermission();
    asking.current = false;
    const next: PushState = p === "granted" ? "granted" : p === "denied" ? "denied" : "prompt";
    last.current = next;
    setState(next);
    return next;
  };

  return { state, turnOn };
}

/**
 * 마이 > 알림의 "휴대폰 알림" 칸(앱 푸시). 앱 안에서만 보인다(웹 브라우저에는 그리지 않는다).
 * 바로 아래 "카카오톡 공고 알림"(알림톡)과 헷갈리지 않게 이름을 "휴대폰 알림"으로 쓴다.
 * 이미 거절했으면 아이폰 · 안드로이드 모두 허용 창이 다시 뜨지 않으므로 휴대폰 설정에서 켜라고 안내한다.
 */
export function AppPushSetting() {
  const { state, turnOn } = usePushState();
  if (state === "hidden") return null;

  return (
    <div className="flex items-center gap-4 rounded-card bg-white p-5 sm:px-7 sm:py-6">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
        <Smartphone className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body-1 font-semibold text-slate-900">
          {state === "granted" ? "휴대폰 알림 · 받는 중" : "휴대폰 알림 · 꺼져 있어요"}
        </p>
        <p className="mt-0.5 text-body-2 font-medium break-keep text-slate-600">
          {state === "granted"
            ? "맞춤 공고 · 지원 마감 소식이 휴대폰 화면에 떠요."
            : state === "denied"
              ? "휴대폰 설정 > 알림 > 한평생 바로취업에서 켤 수 있어요."
              : "맞춤 공고 · 지원 마감 소식을 휴대폰 화면으로 받아 보세요."}
        </p>
      </div>
      {(state === "prompt" || state === "busy") && (
        <button
          type="button"
          onClick={turnOn}
          disabled={state === "busy"}
          className="h-11 shrink-0 rounded-xl bg-baro-blue px-4 text-body-2 font-semibold text-white disabled:opacity-60"
        >
          켜기
        </button>
      )}
    </div>
  );
}

const NUDGE_HIDE_KEY = "baro.pushNudgeHiddenAt";
const NUDGE_HIDE_DAYS = 7;

function nudgeHiddenRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(NUDGE_HIDE_KEY));
    return Boolean(at) && Date.now() - at < NUDGE_HIDE_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/**
 * 앱 홈 맨 위 한 줄: 휴대폰 알림을 아직 허용하지 않은 사람에게만 "켜기"를 보인다.
 * 처음 켤 때 안내 화면의 "알림 받기"를 넘겼거나, 다시 설치해서 허용이 지워진 경우를 잡는다.
 * 이미 거절한 사람(denied)은 단추로 켤 수 없어 보이지 않는다(마이 > 알림에서 설정 방법을 안내한다).
 * X 를 누르거나 허용 창에서 거절하면 7일 동안 숨긴다.
 */
export function AppPushNudge() {
  const { state, turnOn } = usePushState();
  // 첫 그림(서버 · 하이드레이션)에서는 push 상태가 "hidden"이라 어차피 아무것도 안 그려서, 여기서 localStorage 를 읽어도 어긋나지 않는다.
  const [hidden, setHidden] = useState(() => typeof window !== "undefined" && nudgeHiddenRecently());

  if (hidden || (state !== "prompt" && state !== "busy")) return null;

  const hide7Days = () => {
    try {
      localStorage.setItem(NUDGE_HIDE_KEY, String(Date.now()));
    } catch {
      /* 저장이 안 되면 이번 화면에서만 숨긴다 */
    }
    setHidden(true);
  };

  return (
    <div data-track-zone="홈 휴대폰 알림 안내" className="mb-3 flex items-center gap-3 rounded-[22px] bg-white py-3 pr-2 pl-4">
      <BellRing className="size-5 shrink-0 text-baro-blue" aria-hidden />
      <p className="min-w-0 flex-1 text-body-2 font-semibold break-keep text-slate-800">휴대폰 알림이 꺼져 있어요</p>
      <button
        type="button"
        onClick={async () => {
          // 허용하지 않으면 7일 동안 숨긴다. 안드로이드는 거절한 뒤에도 "다시 물을 수 있음"으로 읽혀 매번 다시 뜨지 않게 한다.
          if ((await turnOn()) !== "granted") hide7Days();
        }}
        disabled={state === "busy"}
        className="h-10 shrink-0 rounded-xl bg-baro-blue px-4 text-body-2 font-semibold text-white disabled:opacity-60"
      >
        켜기
      </button>
      <button
        type="button"
        onClick={hide7Days}
        aria-label="7일 동안 보지 않기"
        className="flex size-10 shrink-0 items-center justify-center rounded-full text-slate-500"
      >
        <X className="size-5" />
      </button>
    </div>
  );
}
