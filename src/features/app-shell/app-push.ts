"use client";

/*
  앱 푸시 알림(FCM). 앱(Capacitor) 안에서만 동작하고 웹 브라우저에서는 아무 일도 하지 않는다.

  - 플러그인은 앱에 들어 있는 @capacitor-firebase/messaging 이다. 사이트 쪽에는 npm 패키지를 두지 않고,
    앱이 웹 화면에 넣어 주는 window.Capacitor.Plugins.FirebaseMessaging 를 그대로 부른다.
  - 토큰은 앱이 켜질 때마다 /api/push/register 로 보낸다(회원 연결 · 마지막 사용 시각 갱신).
  - 알림 허용 창은 사용자가 "알림 받기"를 눌렀을 때만 띄운다(아이폰은 묻는 기회가 사실상 한 번이다).
  - 알림 데이터에 url 이 있으면, 알림을 눌렀을 때 그 화면으로 간다(예: { url: "/jobs/123" }).
  - 알림 데이터의 cid(관리자 발송 기록 번호)는 열기 기록에 함께 남겨, 관리자 > 앱 푸시의 "푸시별 반응"에서 센다.
*/

import { sanitizeNextPath } from "@/lib/auth/redirect";

type PermissionState = "granted" | "denied" | "prompt" | "prompt-with-rationale";

interface ListenerHandle {
  remove: () => Promise<void>;
}

interface FirebaseMessagingPlugin {
  checkPermissions: () => Promise<{ receive: PermissionState }>;
  requestPermissions: () => Promise<{ receive: PermissionState }>;
  getToken: () => Promise<{ token: string }>;
  addListener: (
    event: "tokenReceived" | "notificationActionPerformed",
    cb: (event: { token?: string; notification?: { data?: Record<string, unknown> } }) => void,
  ) => Promise<ListenerHandle>;
}

interface CapacitorGlobal {
  getPlatform?: () => string;
  Plugins?: { FirebaseMessaging?: FirebaseMessagingPlugin };
}

function capacitor(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

function messaging(): FirebaseMessagingPlugin | undefined {
  return capacitor()?.Plugins?.FirebaseMessaging;
}

function platform(): "ios" | "android" | null {
  const p = capacitor()?.getPlatform?.();
  return p === "ios" || p === "android" ? p : null;
}

/** 앱 안이고 푸시 플러그인이 있으면 true. */
export function isPushAvailable(): boolean {
  return Boolean(messaging() && platform());
}

/** 지금 알림 허용 상태. 앱이 아니면 null. */
export async function getPushPermission(): Promise<PermissionState | null> {
  const m = messaging();
  if (!m) return null;
  try {
    return (await m.checkPermissions()).receive;
  } catch {
    return null;
  }
}

async function sendToken(token: string) {
  const p = platform();
  if (!token || !p) return;
  try {
    await fetch("/api/push/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, platform: p }),
      credentials: "same-origin",
      keepalive: true,
    });
  } catch {
    /* 다음 실행 때 다시 보낸다 */
  }
}

/** 이미 허용돼 있으면 토큰을 받아 서버에 보낸다. 허용 창은 띄우지 않는다. */
export async function syncPushToken(): Promise<void> {
  const m = messaging();
  if (!m) return;
  try {
    if ((await m.checkPermissions()).receive !== "granted") return;
    const { token } = await m.getToken();
    await sendToken(token);
  } catch {
    /* 플러그인 오류는 조용히 넘긴다 — 푸시가 없어도 앱은 쓸 수 있다 */
  }
}

/** 허용 창에 답한 뒤 window 에 보내는 이벤트 이름. */
export const PUSH_PERMISSION_EVENT = "baro:push-permission";

/** "알림 받기"를 눌렀을 때. 허용 창을 띄우고, 허용하면 토큰을 보낸다. 결과 상태를 돌려준다. */
export async function requestPushPermission(): Promise<PermissionState | null> {
  const m = messaging();
  if (!m) return null;
  try {
    const { receive } = await m.requestPermissions();
    // 홈 안내 줄 · 마이 알림 칸이 상태를 다시 읽게 알린다(온보딩에서 허용한 경우 등).
    window.dispatchEvent(new Event(PUSH_PERMISSION_EVENT));
    if (receive === "granted") {
      // 아이폰은 애플 기기 토큰을 받은 뒤에야 FCM 토큰이 나온다. 허용 직후 바로 실패하면 잠깐 뒤 한 번 더.
      // (그래도 실패하면 tokenReceived 리스너가 나중에 받아 보낸다.)
      try {
        await sendToken((await m.getToken()).token);
      } catch {
        await new Promise((r) => setTimeout(r, 2000));
        await m.getToken().then((r) => sendToken(r.token)).catch(() => {});
      }
    }
    return receive;
  } catch {
    return null;
  }
}

let listenersReady = false;

/**
 * 토큰이 바뀌면 다시 보내고, 알림을 눌러 앱이 열리면 알림에 담긴 url 로 간다.
 * 한 번만 붙인다(루트 레이아웃에서 부른다).
 */
export async function attachPushListeners(
  navigate: (url: string) => void,
  /** 알림을 눌러 열었을 때(활동 기록용). campaignId 는 관리자 발송 기록 번호(알림 데이터의 cid, 없으면 undefined). */
  onPushOpened?: (url: string, campaignId?: string) => void,
): Promise<void> {
  const m = messaging();
  if (!m || listenersReady) return;
  listenersReady = true;
  try {
    await m.addListener("tokenReceived", (e) => {
      if (e.token) void sendToken(e.token);
    });
    await m.addListener("notificationActionPerformed", (e) => {
      const data = e.notification?.data;
      const url = data?.url;
      const cid = typeof data?.cid === "string" ? data.cid : undefined;
      // 우리 사이트 안 경로만 따른다(알림 데이터로 엉뚱한 곳에 보내지 못하게).
      if (typeof url === "string" && url && sanitizeNextPath(url, "") === url) {
        onPushOpened?.(url, cid);
        navigate(url);
      } else {
        // 이동할 곳이 없는 알림도 "열어 봄"은 센다(앱은 지금 화면 그대로 열린다).
        onPushOpened?.("/", cid);
      }
    });
  } catch {
    listenersReady = false;
  }
}
