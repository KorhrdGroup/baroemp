import { NextResponse, type NextRequest } from "next/server";
import {
  isSocialProvider,
  resolveSocialProfile,
  signInWithSocialProfile,
} from "@/lib/auth/social-oauth";
import { afterLoginPath, LAST_SPACE_COOKIE, newMemberLandingPath } from "@/lib/auth/redirect";

function loginWithError(request: NextRequest, code: string, detail?: { provider?: string; reason?: string }): NextResponse {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", code);
  if (detail?.provider) url.searchParams.set("provider", detail.provider);
  if (detail?.reason) url.searchParams.set("reason", detail.reason);
  return NextResponse.redirect(url);
}

/** 소셜 로그인 콜백: code 교환 → 프로필 조회 → 회원 확보 → 세션 발급 → 이동. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isSocialProvider(provider)) return NextResponse.redirect(new URL("/login", request.url));

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError || !code) return loginWithError(request, "social_cancelled", { provider });

  const savedState = request.cookies.get(`social_state_${provider}`)?.value;
  if (!savedState || savedState !== state) return loginWithError(request, "social_state_mismatch", { provider });

  const redirectUri = `${request.nextUrl.origin}/auth/callback/${provider}`;
  const { profile, reason } = await resolveSocialProfile(provider, code, redirectUri, state);
  if (!profile) return loginWithError(request, "social_profile_failed", { provider, reason });

  const result = await signInWithSocialProfile(profile);
  if (!result) return loginWithError(request, "social_signin_failed", { provider });

  // 로그인 성공은 웹은 마이페이지, 앱은 홈으로. 가입한 그때만 온보딩을 한 번 권한다 (알림톡 동의도 그 앞에서 함께 묻는다).
  // 앱은 시작할 때 받아 둔 next(로그인 시트를 연 화면)가 있으면 그 화면으로 돌아간다(afterLoginPath 가 다시 거른다). 웹은 그대로.
  const ua = request.headers.get("user-agent");
  const back = afterLoginPath(ua, request.cookies.get(`social_next_${provider}`)?.value, request.cookies.get(LAST_SPACE_COOKIE)?.value);
  const target = result.isNewUser ? newMemberLandingPath(ua, back) : back;

  const response = NextResponse.redirect(new URL(target, request.url));
  response.cookies.delete(`social_state_${provider}`);
  response.cookies.delete(`social_next_${provider}`);
  return response;
}
