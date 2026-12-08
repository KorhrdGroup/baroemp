import { NextResponse, type NextRequest } from "next/server";
import { afterLoginPath, newMemberLandingPath } from "@/lib/auth/redirect";
import { resolveKakaoNativeProfile, signInWithSocialProfile } from "@/lib/auth/social-oauth";

/**
 * 앱 카카오 로그인(카카오톡으로 바로 로그인). 앱의 BaroKakaoLogin 플러그인이 받은 카카오 액세스 토큰을 받아
 * 우리 카카오 앱이 발급한 토큰인지 확인 → 회원 확보 → 세션 쿠키 발급 → 이동할 주소를 돌려준다.
 * 웹 로그인(/auth/login/kakao → /auth/callback/kakao)과 같은 회원 · 같은 이동 규칙이다.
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
  // (Vercel 뒤에서는 nextUrl.origin 이 실제 주소와 다를 수 있어, 브라우저가 보낸 Origin 의 호스트와 요청 호스트를 비교한다.)
  if (!isSameSite(request)) {
    return NextResponse.json({ ok: false, reason: "origin" }, { status: 403 });
  }

  let accessToken = "";
  // 로그인 시트를 연 화면(앱에서만 쓴다, 아래 afterLoginPath 가 거른다)
  let next = "";
  try {
    const body = (await request.json()) as { accessToken?: unknown; next?: unknown };
    if (typeof body.accessToken === "string") accessToken = body.accessToken.trim();
    if (typeof body.next === "string" && body.next.length <= 2000) next = body.next;
  } catch {
    /* 아래에서 처리 */
  }
  if (!accessToken || accessToken.length > 2000) {
    return NextResponse.json({ ok: false, reason: "token" }, { status: 400 });
  }

  const { profile, reason } = await resolveKakaoNativeProfile(accessToken);
  if (!profile) return NextResponse.json({ ok: false, reason: reason ?? "profile" }, { status: 401 });

  const result = await signInWithSocialProfile(profile);
  if (!result) return NextResponse.json({ ok: false, reason: "signin" }, { status: 500 });

  // 웹 콜백과 같다: 로그인 성공은 앱 홈(웹은 마이페이지), 이번에 새로 가입했으면 온보딩을 한 번 권한다.
  const ua = request.headers.get("user-agent");
  // 앱은 보던 화면(next)이 있으면 그 화면으로 돌아간다(웹 콜백과 같은 afterLoginPath).
  const back = afterLoginPath(ua, next);
  const redirect = result.isNewUser ? newMemberLandingPath(ua, back) : back;
  return NextResponse.json({ ok: true, redirect });
}
