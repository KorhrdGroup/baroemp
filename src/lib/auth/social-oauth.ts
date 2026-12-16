import "server-only";
import { sign as cryptoSign } from "node:crypto";
import { cookies } from "next/headers";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserProfile, recordSignupAcquisition } from "@/services/auth-identity.service";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { normalizePhone } from "@/lib/utils/phone";
import { relinkPushToken } from "@/lib/push/link";
import { linkAnonymousCareraDataToUserSafe } from "@/features/auth/anonymous-merge";

/**
 * 네이버·카카오·애플 소셜 로그인 (자체 OAuth 구현).
 *
 * Supabase의 기본 provider 목록에 네이버가 없어 모든 provider 가 동일한 자체 흐름을 쓴다:
 *  1) /auth/login/{provider}  → state 쿠키 발급 후 provider 인증 페이지로 리다이렉트
 *  2) /auth/callback/{provider} → code 교환 → 프로필 조회 → 계정 확보 → 세션 발급
 *
 * 계정 식별: provider 고유 ID 기반 합성 이메일(nv{id}@social.baroemp.app 등).
 * 수집 항목은 이름·휴대전화번호만 사용한다 (2026-08 확정 정책).
 *
 * 애플(2026-11 추가): 앱스토어 심사가 카카오·네이버 로그인을 쓰는 앱에 애플 로그인을 함께 요구한다.
 *  - scope 를 비워 요청한다. 애플은 휴대폰 번호를 주지 않고, 이름·이메일을 받으려면 form_post(교차 사이트 POST)로
 *    돌아와 SameSite=Lax 인 state 쿠키가 실리지 않는다. 비워 두면 다른 provider 처럼 GET 콜백 그대로 쓸 수 있고,
 *    이름·휴대폰은 가입 직후 온보딩에서 받는다.
 *  - 애플 콘솔의 Return URL 에는 https://www.job24.co.kr/auth/callback/apple 만 등록돼 있다.
 *    애플은 localhost 를 받지 않으므로 로컬에서는 끝까지 시험할 수 없다.
 */

export type SocialProvider = "naver" | "kakao" | "apple";

export interface SocialProfile {
  provider: SocialProvider;
  providerId: string;
  name?: string;
  phone?: string;
  /** 제공자가 이메일 동의항목을 켜 둔 경우에만 온다. 없으면 합성 주소로 계정을 만들고 프로필 이메일은 비워 둔다. */
  email?: string;
  /**
   * 제공자가 "확인된 메일"이라고 한 것만(카카오: is_email_valid · is_email_verified 둘 다 true, 네이버: 받은 메일).
   * 계정 app_metadata.provider_email 로 남겨 이력서 "내 메일로 보내기" 받는 곳에 쓴다(12-11).
   */
  verifiedEmail?: string;
  /** 애플만: 탈퇴 때 연결 해제(토큰 철회)에 쓸 refresh_token 과 그 토큰을 받은 client_id(웹/앱이 다름). */
  appleRevoke?: { clientId: string; refreshToken: string };
}

export function isSocialProvider(value: string): value is SocialProvider {
  return value === "naver" || value === "kakao" || value === "apple";
}

export function isSocialProviderConfigured(provider: SocialProvider): boolean {
  if (provider === "naver") return Boolean(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET);
  if (provider === "apple") {
    return Boolean(
      process.env.APPLE_SERVICES_ID &&
        process.env.APPLE_TEAM_ID &&
        process.env.APPLE_KEY_ID &&
        process.env.APPLE_PRIVATE_KEY,
    );
  }
  return Boolean(process.env.KAKAO_REST_API_KEY);
}

export function buildAuthorizeUrl(provider: SocialProvider, redirectUri: string, state: string): string {
  if (provider === "naver") {
    const url = new URL("https://nid.naver.com/oauth2.0/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", process.env.NAVER_CLIENT_ID!);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    return url.toString();
  }
  if (provider === "apple") {
    // scope 없음 → response_mode=query 가 허용돼 GET 콜백으로 돌아온다 (위 설명 참고).
    const url = new URL("https://appleid.apple.com/auth/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("response_mode", "query");
    url.searchParams.set("client_id", process.env.APPLE_SERVICES_ID!);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    return url.toString();
  }
  const url = new URL("https://kauth.kakao.com/oauth/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", process.env.KAKAO_REST_API_KEY!);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

/** 토큰 교환 결과. 실패하면 provider 가 준 오류 코드(KOE010 등)를 함께 돌려 화면·로그에 쓴다. */
interface TokenExchange {
  token: string | null;
  reason?: string;
  /** 애플만: 탈퇴 때 연결 해제용. */
  appleRefreshToken?: string;
}

async function exchangeCodeForToken(
  provider: SocialProvider,
  code: string,
  redirectUri: string,
  state: string,
): Promise<TokenExchange> {
  if (provider === "naver") {
    const url = new URL("https://nid.naver.com/oauth2.0/token");
    url.searchParams.set("grant_type", "authorization_code");
    url.searchParams.set("client_id", process.env.NAVER_CLIENT_ID!);
    url.searchParams.set("client_secret", process.env.NAVER_CLIENT_SECRET!);
    url.searchParams.set("code", code);
    url.searchParams.set("state", state);
    const res = await fetch(url, { cache: "no-store" });
    const json = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
    if (!json.access_token) {
      console.error("[social-oauth] naver token exchange failed", {
        status: res.status,
        error: json.error,
        description: json.error_description,
      });
    }
    return { token: json.access_token ?? null, reason: json.error };
  }
  if (provider === "apple") {
    const res = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.APPLE_SERVICES_ID!,
        client_secret: appleClientSecret(),
        code,
        redirect_uri: redirectUri,
      }),
      cache: "no-store",
    });
    const json = (await res.json()) as { id_token?: string; refresh_token?: string; error?: string };
    if (!json.id_token) {
      // invalid_client: 키 · Key ID · Team ID · Services ID 중 하나가 틀림. invalid_grant: code 만료 · 재사용 · redirect_uri 불일치.
      console.error("[social-oauth] apple token exchange failed", { status: res.status, error: json.error });
    }
    // 애플은 프로필 조회 API 가 없다. 회원 식별값(sub)은 id_token 안에 들어 있어 그것을 "토큰"으로 넘긴다.
    return { token: json.id_token ?? null, reason: json.error, appleRefreshToken: json.refresh_token };
  }
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: process.env.KAKAO_REST_API_KEY!,
    redirect_uri: redirectUri,
    code,
  });
  if (process.env.KAKAO_CLIENT_SECRET) body.set("client_secret", process.env.KAKAO_CLIENT_SECRET);
  const res = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body,
    cache: "no-store",
  });
  const json = (await res.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
    error_code?: string;
  };
  if (!json.access_token) {
    // 실패 이유를 버리면 콜백은 social_profile_failed 한 줄만 남아 원인을 알 수 없다.
    // access_token은 찍지 않는다 - 실패 응답에는 애초에 없다.
    console.error("[social-oauth] kakao token exchange failed", {
      status: res.status,
      error: json.error,
      errorCode: json.error_code,
      description: json.error_description,
      redirectUri,
      hasClientSecret: Boolean(process.env.KAKAO_CLIENT_SECRET),
    });
  }
  // KOE010(Bad client credentials): 카카오 앱에 Client Secret 이 켜져 있는데 서버에 KAKAO_CLIENT_SECRET 이 없거나 REST 키가 틀림.
  // KOE303: redirect_uri 가 카카오 콘솔에 등록된 것과 다름. KOE320: code 만료·재사용.
  return { token: json.access_token ?? null, reason: json.error_code ?? json.error };
}

async function fetchSocialProfile(provider: SocialProvider, accessToken: string): Promise<SocialProfile | null> {
  if (provider === "apple") return appleProfileFromIdToken(accessToken);
  if (provider === "naver") {
    const res = await fetch("https://openapi.naver.com/v1/nid/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    const json = (await res.json()) as {
      resultcode?: string;
      response?: { id?: string; name?: string; mobile?: string; email?: string };
    };
    if (json.resultcode !== "00" || !json.response?.id) return null;
    return {
      provider,
      providerId: json.response.id,
      name: json.response.name,
      phone: normalizePhone(json.response.mobile),
      email: normalizeEmail(json.response.email),
      verifiedEmail: normalizeEmail(json.response.email),
    };
  }
  const res = await fetch("https://kapi.kakao.com/v2/user/me", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const json = (await res.json()) as {
    id?: number;
    msg?: string;
    code?: number;
    kakao_account?: {
      name?: string;
      phone_number?: string;
      email?: string;
      is_email_valid?: boolean;
      is_email_verified?: boolean;
      profile?: { nickname?: string };
    };
  };
  if (!json.id) {
    console.error("[social-oauth] kakao profile fetch failed", {
      status: res.status,
      code: json.code,
      msg: json.msg,
    });
    return null;
  }
  // 카카오 전화번호는 "+82 10-1234-5678" 형태 → 국내 표기로 변환
  const rawPhone = json.kakao_account?.phone_number?.replace(/^\+82\s?/, "0");
  return {
    provider,
    providerId: String(json.id),
    name: json.kakao_account?.name ?? json.kakao_account?.profile?.nickname,
    phone: normalizePhone(rawPhone),
    email: normalizeEmail(json.kakao_account?.email),
    verifiedEmail:
      json.kakao_account?.is_email_valid && json.kakao_account?.is_email_verified ? normalizeEmail(json.kakao_account.email) : undefined,
  };
}

/**
 * 애플 토큰 교환에 쓰는 client_secret. 애플이 준 .p8 키로 서명한 ES256 JWT 이다.
 * 매 요청마다 새로 만들고 5분만 유효하게 둔다 (애플 상한은 6개월).
 */
function appleClientSecret(clientId: string = process.env.APPLE_SERVICES_ID!): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "ES256", kid: process.env.APPLE_KEY_ID! };
  const payload = {
    iss: process.env.APPLE_TEAM_ID!,
    iat: now,
    exp: now + 300,
    aud: "https://appleid.apple.com",
    sub: clientId,
  };
  const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const key = normalizeApplePrivateKey(process.env.APPLE_PRIVATE_KEY!);
  const signature = cryptoSign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
  return `${input}.${signature.toString("base64url")}`;
}

/**
 * .p8 키를 어떤 모양으로 붙여 넣었든 올바른 PEM 으로 다시 만든다.
 * Vercel 에 넣을 때 줄바꿈이 공백으로 바뀌거나 \n 글자로 들어가거나, 따옴표 · 머리줄이 붙거나 빠지면
 * crypto 가 "DECODER routines::unsupported" 로 읽지 못한다(2026-11-30 운영에서 실제로 겪음).
 * 머리 · 꼬리줄과 따옴표 · 공백을 걷어 내고 본문(base64)만 남긴 뒤 64자씩 다시 접는다.
 */
function normalizeApplePrivateKey(raw: string): string {
  const body = raw
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) [A-Z ]*PRIVATE KEY-----/g, "")
    .replace(/["'\s]/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`;
}

function base64url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

/**
 * 애플 id_token 에서 회원 식별값을 꺼낸다.
 * 이 토큰은 애플 토큰 엔드포인트에서 우리 client_secret 으로 TLS 직접 받은 것이라 서명 검증은 생략하고(OIDC 3.1.3.7),
 * 발급자 · 대상 · 만료만 확인한다.
 */
function appleProfileFromIdToken(idToken: string, audience: string = process.env.APPLE_SERVICES_ID!): SocialProfile | null {
  try {
    const part = idToken.split(".")[1];
    const claims = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as {
      iss?: string;
      aud?: string | string[];
      exp?: number;
      sub?: string;
    };
    const valid =
      claims.iss === "https://appleid.apple.com" &&
      // 애플은 aud 를 문자열로 주지만 OIDC 규격상 배열도 허용된다.
      (Array.isArray(claims.aud) ? claims.aud.includes(audience) : claims.aud === audience) &&
      typeof claims.exp === "number" &&
      claims.exp * 1000 > Date.now() &&
      Boolean(claims.sub);
    if (!valid) {
      console.error("[social-oauth] apple id_token claims rejected", { iss: claims.iss, aud: claims.aud });
      return null;
    }
    // 이메일 · 이름은 받지 않는다(scope 없음). 이름 · 휴대폰은 온보딩에서 받는다.
    return { provider: "apple", providerId: claims.sub! };
  } catch {
    return null;
  }
}

function normalizeEmail(value: string | undefined): string | undefined {
  const v = value?.trim().toLowerCase();
  return v && v.includes("@") ? v : undefined;
}

/** 합성 계정 주소(소셜/전화 가입). 회원에게 보여줄 이메일이 아니다. */
export function isSyntheticEmail(email: string | null | undefined): boolean {
  return Boolean(email && /@(social|member)\.baroemp\.app$/i.test(email));
}

export interface SocialProfileResolution {
  profile: SocialProfile | null;
  /** 실패했을 때 provider 오류 코드. 화면에 "(오류 코드 KOE010)" 처럼 붙여 원인을 찾게 한다. */
  reason?: string;
}

export async function resolveSocialProfile(
  provider: SocialProvider,
  code: string,
  redirectUri: string,
  state: string,
): Promise<SocialProfileResolution> {
  /*
    키 모양이 틀렸거나(애플 .p8 을 Vercel 에 잘못 붙여 넣은 경우 crypto.sign 이 던진다), 제공자가 JSON 이 아닌
    오류 화면을 주거나, 네트워크가 끊기면 예외가 난다. 그대로 두면 콜백이 빈 500 화면이 되므로
    "로그인 실패, 다시 시도" 안내로 돌린다.
  */
  try {
    const { token, reason, appleRefreshToken } = await exchangeCodeForToken(provider, code, redirectUri, state);
    if (!token) return { profile: null, reason: reason ?? "token" };
    const fetched = await fetchSocialProfile(provider, token);
    const profile =
      fetched && provider === "apple" && appleRefreshToken
        ? { ...fetched, appleRevoke: { clientId: process.env.APPLE_SERVICES_ID!, refreshToken: appleRefreshToken } }
        : fetched;
    return { profile, reason: profile ? undefined : "profile" };
  } catch (error) {
    console.error(`[social-oauth] ${provider} profile resolution threw`, {
      message: error instanceof Error ? error.message : String(error),
    });
    return { profile: null, reason: "exception" };
  }
}

/**
 * 카카오 개발자 콘솔 "한평생바로취업" 앱 ID. 공개 값이다(콘솔 상단에 그대로 보인다).
 * 앱에서 넘어온 토큰이 이 앱이 발급한 것인지 확인할 때 쓴다.
 */
const KAKAO_APP_ID = Number(process.env.KAKAO_APP_ID || 1558261);

/**
 * 앱(카카오톡으로 바로 로그인)이 넘겨준 카카오 액세스 토큰으로 프로필을 확인한다.
 *
 * 웹 흐름과 달리 code 교환을 서버가 하지 않으므로, 토큰을 그대로 믿으면 안 된다:
 * 다른 카카오 앱에서 받은 토큰을 가져와도 /v2/user/me 는 통과하기 때문에(그 앱 기준 회원 번호가 나온다)
 * 반드시 access_token_info 로 "우리 앱이 발급한 토큰인지"를 먼저 본다.
 * 같은 카카오 앱이라 회원 번호도 웹 로그인과 같다 — 기존 카카오 회원이 그대로 이어진다.
 */
export async function resolveKakaoNativeProfile(accessToken: string): Promise<SocialProfileResolution> {
  try {
    const infoRes = await fetch("https://kapi.kakao.com/v1/user/access_token_info", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    const info = (await infoRes.json()) as { id?: number; app_id?: number; code?: number };
    if (!infoRes.ok || !info.id) return { profile: null, reason: "token" };
    if (info.app_id !== KAKAO_APP_ID) {
      console.error("[social-oauth] kakao native token from another app", { appId: info.app_id });
      return { profile: null, reason: "token" };
    }
    const profile = await fetchSocialProfile("kakao", accessToken);
    if (!profile || profile.providerId !== String(info.id)) return { profile: null, reason: "profile" };
    return { profile };
  } catch (error) {
    console.error("[social-oauth] kakao native profile resolution threw", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { profile: null, reason: "exception" };
  }
}

/**
 * 앱 네이버 로그인(네이버 앱으로 바로 로그인): 앱의 BaroNaverLogin 플러그인이 받은 리프레시 토큰으로 회원 프로필을 얻는다.
 * 네이버 액세스 토큰에는 "어느 앱이 받은 토큰인지" 알려 주는 확인 API 가 없어서, 리프레시 토큰을 우리 client_id · client_secret 으로
 * 갱신해 본다 — 우리 애플리케이션이 발급한 토큰이 아니면 네이버가 거절한다(남의 앱이 받은 토큰으로 들어오지 못하게).
 * 갱신으로 받은 새 액세스 토큰으로만 프로필을 읽는다.
 */
export async function resolveNaverNativeProfile(refreshToken: string): Promise<SocialProfileResolution> {
  if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) return { profile: null, reason: "config" };
  try {
    const url = new URL("https://nid.naver.com/oauth2.0/token");
    url.searchParams.set("grant_type", "refresh_token");
    url.searchParams.set("client_id", process.env.NAVER_CLIENT_ID);
    url.searchParams.set("client_secret", process.env.NAVER_CLIENT_SECRET);
    url.searchParams.set("refresh_token", refreshToken);
    const res = await fetch(url, { method: "POST", cache: "no-store" });
    const json = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
    if (!json.access_token) {
      console.error("[social-oauth] naver native token refresh failed", {
        status: res.status,
        error: json.error,
        description: json.error_description,
      });
      return { profile: null, reason: "token" };
    }
    const profile = await fetchSocialProfile("naver", json.access_token);
    return profile ? { profile } : { profile: null, reason: "profile" };
  } catch (error) {
    console.error("[social-oauth] naver native profile resolution threw", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { profile: null, reason: "exception" };
  }
}

/** 앱(아이폰)의 번들 ID. 앱 애플 로그인의 client_id 이자 id_token 의 aud 다(웹은 Services ID). */
const APPLE_APP_BUNDLE_ID = process.env.APPLE_APP_BUNDLE_ID || "kr.co.job24.baro";

/**
 * 앱 애플 로그인(아이폰 시스템 창): 앱의 BaroAppleLogin 플러그인이 받은 authorizationCode 를
 * 번들 ID 를 client_id 로, 같은 .p8 키로 만든 client_secret 으로 애플에 바꿔 받는다(앱 코드는 redirect_uri 없음).
 * 우리 키로 받은 id_token 이라 서명 검증 대신 발급자 · 대상(번들 ID) · 만료만 본다. 회원 식별값(sub)은
 * 같은 팀의 Services ID(웹)와 같아서 웹 애플 로그인과 같은 회원으로 잡힌다.
 */
export async function resolveAppleNativeProfile(authorizationCode: string): Promise<SocialProfileResolution> {
  if (!process.env.APPLE_TEAM_ID || !process.env.APPLE_KEY_ID || !process.env.APPLE_PRIVATE_KEY) {
    return { profile: null, reason: "config" };
  }
  try {
    const res = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: APPLE_APP_BUNDLE_ID,
        client_secret: appleClientSecret(APPLE_APP_BUNDLE_ID),
        code: authorizationCode,
      }),
      cache: "no-store",
    });
    const json = (await res.json()) as { id_token?: string; refresh_token?: string; error?: string };
    if (!json.id_token) {
      console.error("[social-oauth] apple native token exchange failed", { status: res.status, error: json.error });
      return { profile: null, reason: json.error ?? "token" };
    }
    const profile = appleProfileFromIdToken(json.id_token, APPLE_APP_BUNDLE_ID);
    if (!profile) return { profile: null, reason: "profile" };
    return {
      profile: json.refresh_token
        ? { ...profile, appleRevoke: { clientId: APPLE_APP_BUNDLE_ID, refreshToken: json.refresh_token } }
        : profile,
    };
  } catch (error) {
    console.error("[social-oauth] apple native profile resolution threw", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { profile: null, reason: "exception" };
  }
}

/**
 * 회원 탈퇴 때 애플 연결 해제(앱스토어 심사 5.1.1(v)). 저장해 둔 refresh_token 을 그 토큰을 받은 client_id 로 철회한다.
 * 저장된 토큰이 없으면(애플 회원이 아니거나, 이 기능 전에 가입) 아무것도 하지 않는다. 실패해도 탈퇴는 막지 않는다.
 * @returns "revoked" | "none"(애플 회원 아님) | "missing"(애플 회원인데 저장된 토큰 없음) | "failed"
 */
export async function revokeAppleTokenForUser(userId: string): Promise<"revoked" | "none" | "missing" | "failed"> {
  const admin = createAdminSupabaseClient();
  if (!admin) return "failed";
  const { data, error } = await admin.from("apple_auth_tokens").select("client_id, refresh_token").eq("user_id", userId);
  // 읽기 실패를 "없음"으로 보면 철회 없이 탈퇴가 진행되고 토큰 행도 같이 지워져 다시 할 길이 없다 — 실패로 알린다.
  if (error) return "failed";
  const rows = (data ?? []) as { client_id: string; refresh_token: string }[];
  if (rows.length === 0) {
    // 애플 회원인데 토큰이 없으면(이 기능 전에 가입 · 그 뒤로 다시 로그인 안 함) 따로 알린다(몇 명인지 파악용).
    const { data: authUser } = await admin.auth.admin.getUserById(userId);
    const email = authUser?.user?.email ?? "";
    return email.startsWith("ap") && email.endsWith("@social.baroemp.app") ? "missing" : "none";
  }
  if (!process.env.APPLE_TEAM_ID || !process.env.APPLE_KEY_ID || !process.env.APPLE_PRIVATE_KEY) return "failed";

  // 웹 · 앱 토큰이 둘 다 있으면 둘 다 철회한다. 하나라도 실패하면 "failed".
  const results = await Promise.all(
    rows.map(async (row) => {
      try {
        const res = await fetch("https://appleid.apple.com/auth/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: row.client_id,
            client_secret: appleClientSecret(row.client_id),
            token: row.refresh_token,
            token_type_hint: "refresh_token",
          }),
          cache: "no-store",
          // 애플이 늦어도 탈퇴가 서버 제한 시간에 걸려 통째로 실패하지 않게 짧게 끊는다.
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) {
          console.error("[social-oauth] apple revoke failed", { status: res.status, clientId: row.client_id });
          return false;
        }
        return true;
      } catch (err) {
        console.error("[social-oauth] apple revoke threw", { message: err instanceof Error ? err.message : String(err) });
        return false;
      }
    }),
  );
  return results.every(Boolean) ? "revoked" : "failed";
}

function socialAccountEmail(profile: SocialProfile): string {
  const prefix = profile.provider === "naver" ? "nv" : profile.provider === "apple" ? "ap" : "kk";
  return `${prefix}${profile.providerId.toLowerCase().replace(/[^a-z0-9]/g, "")}@social.baroemp.app`;
}

/**
 * 소셜 프로필로 회원을 확보하고 현재 요청에 세션 쿠키를 발급한다.
 * @returns isNewUser - 이번에 새로 가입된 회원인지 (온보딩 이동 판단용)
 */
export async function signInWithSocialProfile(
  profile: SocialProfile,
): Promise<{ isNewUser: boolean } | null> {
  const admin = createAdminSupabaseClient();
  const supabase = await createServerSupabaseClient();
  if (!admin || !supabase) return null;

  const email = socialAccountEmail(profile);
  let isNewUser = false;

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      name: profile.name,
      phone: profile.phone,
      social_provider: profile.provider,
      social_provider_id: profile.providerId,
    },
    // 제공자가 확인한 메일 — app_metadata 는 서비스 키로만 바뀐다(user_metadata 는 회원이 스스로 고칠 수 있어 쓰지 않는다)
    ...(profile.verifiedEmail ? { app_metadata: { provider_email: profile.verifiedEmail } } : {}),
  });

  let userId = created?.user?.id;
  if (createError) {
    const already = createError.message.toLowerCase().includes("already") || createError.status === 422;
    if (!already) return null;
  } else {
    isNewUser = true;
  }

  // 세션 발급: magiclink 토큰을 서버에서 생성해 즉시 검증한다 (메일 발송 없음).
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError || !linkData.properties?.hashed_token) return null;
  if (!userId) userId = linkData.user?.id;

  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: linkData.properties.hashed_token,
  });
  if (verifyError || !userId) return null;

  await ensureUserProfile({
    userId,
    name: profile.name,
    phone: profile.phone,
    email: profile.email,
  });

  // 제공자가 확인한 메일을 계정 app_metadata 에 남긴다(서비스 키로만 바뀌어 회원이 못 고친다 — 이력서 "내 메일로 보내기" 받는 곳).
  // 이미 같으면 그대로. 실패해도 로그인은 계속
  if (!isNewUser) {
    const { data: current } = await admin.auth.admin.getUserById(userId);
    const saved = current?.user?.app_metadata?.provider_email ?? null;
    const next = profile.verifiedEmail ?? null;
    if (current?.user && saved !== next) {
      const { error: metaError } = await admin.auth.admin.updateUserById(userId, { app_metadata: { provider_email: next } });
      if (metaError) console.error("[social] provider_email 저장 실패", metaError.message);
    }
  }

  /*
    프로필 이메일 정리. 가입 트리거가 auth 이메일(합성 주소)을 그대로 복사하므로,
    제공자가 실제 이메일을 줬으면 그걸로 덮고, 없으면 합성 주소는 비워 둔다.
    빈 칸이어야 온보딩·마이페이지에서 회원이 직접 채울 수 있다.
  */
  const { data: existingProfile } = await admin.from("profiles").select("email").eq("id", userId).maybeSingle();
  const currentEmail = (existingProfile?.email as string | null) ?? null;
  if (profile.email && currentEmail !== profile.email && (!currentEmail || isSyntheticEmail(currentEmail))) {
    await admin.from("profiles").update({ email: profile.email }).eq("id", userId);
  } else if (!profile.email && isSyntheticEmail(currentEmail)) {
    await admin.from("profiles").update({ email: null }).eq("id", userId);
  }

  // 애플: 탈퇴 때 연결 해제에 쓸 refresh_token 을 저장(웹 · 앱 따로, 같은 쪽은 최근 것으로 덮는다). 실패해도 로그인은 계속.
  if (profile.appleRevoke) {
    const { error: tokenError } = await admin.from("apple_auth_tokens").upsert(
      {
        user_id: userId,
        client_id: profile.appleRevoke.clientId,
        refresh_token: profile.appleRevoke.refreshToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,client_id" },
    );
    if (tokenError) console.error("[social-oauth] apple refresh_token save failed", { message: tokenError.message });
  }

  // 앱이면 이 기기의 푸시 알림을 방금 로그인한 회원으로 잇는다.
  await relinkPushToken(userId);

  /*
    비회원으로 남긴 기록(진단 · 상담 신청 등)을 회원 것으로 옮긴다. 이메일 가입 · 로그인(auth-actions.ts)과 같은 처리.
    예전에는 소셜 로그인에서 빠져 있어, 비회원 상담 신청이 회원과 이어지지 않아 탈퇴해도 지워지지 않았다.
    보조 기능이라 실패해도 로그인은 계속한다(Safe 래퍼).
  */
  const anonymousId = (await cookies()).get("baro_anonymous_id")?.value;
  if (anonymousId) await linkAnonymousCareraDataToUserSafe(anonymousId, userId);

  if (isNewUser) await recordSignupAcquisition(userId);

  await logActivityEvent({
    userId,
    eventType: isNewUser ? "signup_completed" : "login_completed",
    entityType: "career_profile",
    metadata: { socialProvider: profile.provider, hasPhone: Boolean(profile.phone) },
  });

  /*
    온보딩은 가입한 그때 한 번만 권한다. 취업 정보가 비어 있다고 로그인마다 문항으로 보내면,
    채우지 않기로 한 회원은 들어올 때마다 같은 길을 막고 서 있는 셈이다.
    나중에 채우고 싶으면 마이페이지 1단계에서 이어서 할 수 있다.
  */
  return { isNewUser };
}
