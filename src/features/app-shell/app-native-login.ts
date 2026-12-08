"use client";

/*
  앱 소셜 로그인 — 카카오톡 · 네이버 앱으로 바로 로그인한다(아이디 · 비밀번호를 다시 넣지 않는다).
  앱(apps/mobile/plugins/kakao-login · naver-login)이 웹 화면에 넣어 주는
  window.Capacitor.Plugins.BaroKakaoLogin · BaroNaverLogin · BaroAppleLogin(아이폰만) 을 부른다.
  웹 브라우저나 그 플러그인이 없는 옛 앱 빌드에서는 쓰지 않고, 원래 웹 로그인(/auth/login/{provider})으로 간다.
*/

export type NativeLoginProvider = "kakao" | "naver" | "apple";

interface NativeLoginPlugin {
  login: () => Promise<{ accessToken?: string; refreshToken?: string; authorizationCode?: string }>;
}

const PLUGIN_NAME: Record<NativeLoginProvider, string> = {
  kakao: "BaroKakaoLogin",
  naver: "BaroNaverLogin",
  apple: "BaroAppleLogin",
};

function plugin(provider: NativeLoginProvider): NativeLoginPlugin | undefined {
  if (typeof window === "undefined") return undefined;
  const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, NativeLoginPlugin | undefined> } }).Capacitor;
  return cap?.Plugins?.[PLUGIN_NAME[provider]];
}

/** 앱 안이고 그 로그인 플러그인이 든 빌드면 true. */
export function isNativeLoginAvailable(provider: NativeLoginProvider): boolean {
  return Boolean(plugin(provider));
}

export type NativeLoginOutcome =
  /** 로그인 성공 — 이 주소로 이동한다. */
  | { kind: "done"; redirect: string }
  /** 사용자가 앱에서 취소함 — 아무것도 하지 않는다. */
  | { kind: "cancelled" }
  /** 앱 쪽 로그인이 안 됨 — 웹 로그인으로 대신한다. */
  | { kind: "fallback" }
  /** 로그인은 됐는데 서버 확인 · 가입이 실패함. */
  | { kind: "failed"; reason: string };

/**
 * 서버로 보낼 값. 카카오는 액세스 토큰(서버가 app_id 로 우리 앱 토큰인지 확인),
 * 네이버는 리프레시 토큰(서버가 우리 키로 갱신해 보아 우리 앱 토큰인지 확인)을 보낸다.
 */
function serverBody(
  provider: NativeLoginProvider,
  r: { accessToken?: string; refreshToken?: string; authorizationCode?: string },
): Record<string, string> | null {
  if (provider === "kakao") return r.accessToken ? { accessToken: r.accessToken } : null;
  // 애플은 authorizationCode(서버가 우리 키로 바꿔 받아 확인).
  if (provider === "apple") return r.authorizationCode ? { authorizationCode: r.authorizationCode } : null;
  return r.refreshToken ? { refreshToken: r.refreshToken } : null;
}

/** 서버가 이렇게 답하면 앱 로그인 설정 문제라 웹 로그인으로 넘긴다(회원 쪽 문제가 아님). */
const SETUP_FAILURES = new Set(["config", "invalid_client", "unauthorized_client"]);

/**
 * onTokenReceived: 토큰을 받아 서버 확인을 시작할 때 부른다(그 뒤로는 화면이 단추를 다시 풀지 않게).
 * next: 로그인 뒤 돌아갈 화면(로그인 시트를 연 화면). 서버가 앱 요청일 때만 걸러 쓴다(lib/auth/redirect afterLoginPath).
 */
export async function loginWithNative(
  provider: NativeLoginProvider,
  onTokenReceived?: () => void,
  next?: string,
): Promise<NativeLoginOutcome> {
  const p = plugin(provider);
  if (!p) return { kind: "fallback" };

  let body: Record<string, string> | null;
  try {
    body = serverBody(provider, await p.login());
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    return code === "CANCELLED" ? { kind: "cancelled" } : { kind: "fallback" };
  }
  if (!body) return { kind: "fallback" };
  onTokenReceived?.();

  try {
    const res = await fetch(`/api/auth/${provider}/native`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next ? { ...body, next } : body),
      credentials: "same-origin",
    });
    const json = (await res.json()) as { ok?: boolean; redirect?: string; reason?: string };
    const redirect = json.redirect;
    if (json.ok && typeof redirect === "string" && redirect.startsWith("/") && !redirect.startsWith("//")) {
      return { kind: "done", redirect };
    }
    // 앱 쪽 설정 문제(애플 콘솔 설정 누락 등)로 서버 확인이 안 되면, 막지 말고 웹 로그인으로 대신한다.
    if (json.reason && SETUP_FAILURES.has(json.reason)) return { kind: "fallback" };
    return { kind: "failed", reason: json.reason ?? "profile" };
  } catch {
    return { kind: "failed", reason: "exception" };
  }
}
