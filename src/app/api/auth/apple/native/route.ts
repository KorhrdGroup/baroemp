import { NextResponse, type NextRequest } from "next/server";
import { loginLandingPath, newMemberLandingPath } from "@/lib/auth/redirect";
import { resolveAppleNativeProfile, signInWithSocialProfile } from "@/lib/auth/social-oauth";

/**
 * 앱 애플 로그인(아이폰 시스템 창). 앱의 BaroAppleLogin 플러그인이 받은 authorizationCode 를 받아
 * 우리 키로 애플에 바꿔 받고(우리 앱에게 발급된 것인지 확인) → 회원 확보 → 세션 쿠키 발급 → 이동할 주소를 돌려준다.
 * 웹 로그인(/auth/login/apple → /auth/callback/apple)과 같은 회원 · 같은 이동 규칙이다.
 */
function isSameSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  // 다른 사이트가 사용자 몰래 이 주소를 불러 남의 계정으로 로그인시키지 못하게, 우리 사이트에서 온 요청만 받는다.
  if (!isSameSite(request)) {
    return NextResponse.json({ ok: false, reason: "origin" }, { status: 403 });
  }

  let authorizationCode = "";
  try {
    const body = (await request.json()) as { authorizationCode?: unknown };
    if (typeof body.authorizationCode === "string") authorizationCode = body.authorizationCode.trim();
  } catch {
    /* 아래에서 처리 */
  }
  if (!authorizationCode || authorizationCode.length > 2000) {
    return NextResponse.json({ ok: false, reason: "token" }, { status: 400 });
  }

  const { profile, reason } = await resolveAppleNativeProfile(authorizationCode);
  if (!profile) return NextResponse.json({ ok: false, reason: reason ?? "profile" }, { status: 401 });

  const result = await signInWithSocialProfile(profile);
  if (!result) return NextResponse.json({ ok: false, reason: "signin" }, { status: 500 });

  // 웹 콜백과 같다: 로그인 성공은 앱 홈(웹은 마이페이지), 이번에 새로 가입했으면 온보딩을 한 번 권한다.
  const ua = request.headers.get("user-agent");
  const redirect = result.isNewUser ? newMemberLandingPath(ua) : loginLandingPath(ua);
  return NextResponse.json({ ok: true, redirect });
}
