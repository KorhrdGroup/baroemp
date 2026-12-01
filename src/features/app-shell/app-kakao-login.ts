"use client";

/*
  앱 카카오 로그인 — 카카오톡 앱으로 바로 로그인한다(아이디 · 비밀번호를 다시 넣지 않는다).
  앱(apps/mobile/plugins/kakao-login)이 웹 화면에 넣어 주는 window.Capacitor.Plugins.BaroKakaoLogin 을 부른다.
  웹 브라우저나 이 플러그인이 없는 옛 앱 빌드에서는 쓰지 않고, 원래 웹 로그인(/auth/login/kakao)으로 간다.
*/

interface BaroKakaoLoginPlugin {
  login: () => Promise<{ accessToken: string }>;
}

function plugin(): BaroKakaoLoginPlugin | undefined {
  if (typeof window === "undefined") return undefined;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { BaroKakaoLogin?: BaroKakaoLoginPlugin } } }).Capacitor;
  return cap?.Plugins?.BaroKakaoLogin;
}

/** 앱 안이고 카카오 로그인 플러그인이 든 빌드면 true. */
export function isNativeKakaoLoginAvailable(): boolean {
  return Boolean(plugin());
}

export type NativeKakaoLoginOutcome =
  /** 로그인 성공 — 이 주소로 이동한다. */
  | { kind: "done"; redirect: string }
  /** 사용자가 카카오톡에서 취소함 — 아무것도 하지 않는다. */
  | { kind: "cancelled" }
  /** 앱 쪽 카카오 로그인이 안 됨 — 웹 로그인으로 대신한다. */
  | { kind: "fallback" }
  /** 카카오 로그인은 됐는데 서버 확인 · 가입이 실패함. */
  | { kind: "failed"; reason: string };

/** onTokenReceived: 카카오 토큰을 받아 서버 확인을 시작할 때 부른다(그 뒤로는 화면이 단추를 다시 풀지 않게). */
export async function loginWithNativeKakao(onTokenReceived?: () => void): Promise<NativeKakaoLoginOutcome> {
  const p = plugin();
  if (!p) return { kind: "fallback" };

  let accessToken: string;
  try {
    accessToken = (await p.login()).accessToken;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    return code === "CANCELLED" ? { kind: "cancelled" } : { kind: "fallback" };
  }
  if (!accessToken) return { kind: "fallback" };
  onTokenReceived?.();

  try {
    const res = await fetch("/api/auth/kakao/native", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken }),
      credentials: "same-origin",
    });
    const json = (await res.json()) as { ok?: boolean; redirect?: string; reason?: string };
    const redirect = json.redirect;
    if (json.ok && typeof redirect === "string" && redirect.startsWith("/") && !redirect.startsWith("//")) {
      return { kind: "done", redirect };
    }
    return { kind: "failed", reason: json.reason ?? "profile" };
  } catch {
    return { kind: "failed", reason: "exception" };
  }
}
