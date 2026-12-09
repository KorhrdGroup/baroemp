import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { captureAcquisitionTouch } from "@/lib/acquisition/acquisition-cookies";
import { buildLoginRedirectUrl, isAdminPath, isAuthPath, isEmployerPath, isProtectedPath, LAST_SPACE_COOKIE, loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { getSupabaseAnonKey, getSupabaseUrl, hasPublicSupabaseConfig } from "@/lib/supabase/env";

/**
 * Next.js 16 Proxy (구 middleware).
 *
 * 이 파일은 "낙관적(optimistic) 검사"만 수행한다:
 * - Supabase 세션 쿠키를 갱신하고 로그인 여부를 본다 (auth.getClaims(), 현지 JWT 검증).
 * - 로그인 필요 Route(/assessment, /jobs, /benefits, /mypage)에 비로그인 접근 시 /login?next=로 리다이렉트.
 * - 관리자 Route(/admin/**)는 "로그인 여부"까지만 여기서 걸러내고, 실제 role 검사는
 *   각 페이지의 Server Component(requireAdmin())에서 DB를 조회해 수행한다
 *   (Next.js 공식 가이드: Proxy에서 DB 조회를 하지 않는다).
 * - 로그인 상태로 /login, /signup 접근 시 next 파라미터 또는 기본 페이지로 되돌린다.
 * - UTM 유입 정보를 first/last-touch 쿠키에 캡처한다 (회원가입 시 user_acquisition에 반영).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const pathname = request.nextUrl.pathname;

  const legacy = legacySupportRedirect(request) ?? bizShortRedirect(request);
  if (legacy) return legacy;

  if (!hasPublicSupabaseConfig()) {
    // Supabase 환경변수가 없는 개발 초기 상태 - Auth 검사를 건너뛴다 (Mock Mode 호환).
    captureAcquisitionTouch(request, response);
    return response;
  }

  const supabase = createServerClient(getSupabaseUrl()!, getSupabaseAnonKey()!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  /*
    createServerClient 와 auth 호출 사이에 다른 로직을 넣지 않는다 (세션 갱신 실패 방지, 공식 권고).
    getUser() 는 요청마다 Auth 서버를 한 번 다녀왔다. getClaims() 는 JWT 를 공개키(JWKS, 한 번 받아 캐시)로
    현지에서 검증하고 만료됐으면 갱신만 서버에 맡긴다 - 페이지마다 왕복 하나가 준다.
    실제 회원 정보는 각 페이지의 getCurrentUser() 가 다시 확인하므로 여기서는 "로그인 여부"만 본다.
  */
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims?.sub ? { id: claims.claims.sub } : null;

  if (isProtectedPath(pathname) && !user) {
    return NextResponse.redirect(buildLoginRedirectUrl(pathname, request.nextUrl.search, request.url));
  }

  if (isAdminPath(pathname) && !user) {
    return NextResponse.redirect(buildLoginRedirectUrl(pathname, request.nextUrl.search, request.url));
  }

  /*
    로그인 화면에서 내보낼 때만 Auth 서버로 한 번 더 확인한다. 서버에서 이미 끝난 세션(다른 곳에서 로그아웃,
    비밀번호 변경 등)도 JWT 서명은 만료 전까지 유효해 getClaims() 는 로그인으로 본다. 그대로 /mypage 로
    보내면 페이지의 getUser() 는 비로그인으로 보고 다시 /login 으로 보내 무한 반복된다.
    getUser() 가 실패하면 쿠키도 지워진다(setAll).
  */
  if (isAuthPath(pathname) && user && !(await supabase.auth.getUser()).data.user) {
    captureAcquisitionTouch(request, response);
    return response;
  }

  if (isAuthPath(pathname) && user) {
    // 화면 쪽과 같은 검사를 쓴다. "/\\evil.com" · "/%09/evil.com" 처럼 브라우저가 바깥 주소로 읽는 값을 막는다.
    const target = sanitizeNextPath(request.nextUrl.searchParams.get("next"), loginLandingPath(request.headers.get("user-agent")));
    return NextResponse.redirect(new URL(target, request.url));
  }

  rememberSpace(request, response, Boolean(user));
  captureAcquisitionTouch(request, response);
  return response;
}

/**
 * 로그인한 회원이 화면을 열 때 지금 공간(사장님 /employer 아래 · 그 밖은 구직자)을 쿠키에 적는다 - 다음 로그인 때 그 공간으로(afterLoginPath).
 * 로그아웃 상태는 적지 않는다: 사장님 보드에서 로그아웃하면 홈으로 가는데, 그걸로 구직자로 바뀌면 안 된다.
 * 미리 받기(prefetch) · 서버 동작(POST) · 로그인 화면 · api 는 실제로 옮겨 간 게 아니라 건너뛴다.
 */
function rememberSpace(request: NextRequest, response: NextResponse, signedIn: boolean) {
  if (!signedIn || request.method !== "GET") return;
  const h = request.headers;
  if (h.get("next-router-prefetch") || h.get("purpose") === "prefetch" || h.get("sec-purpose")?.includes("prefetch")) return;
  const { pathname } = request.nextUrl;
  if (isAuthPath(pathname) || /^\/(?:api|auth|admin)(?:\/|$)/.test(pathname)) return;
  const space = isEmployerPath(pathname) ? "employer" : "seeker";
  if (request.cookies.get(LAST_SPACE_COOKIE)?.value === space) return;
  response.cookies.set(LAST_SPACE_COOKIE, space, { path: "/", maxAge: 60 * 60 * 24 * 180, sameSite: "lax", httpOnly: true });
}

/**
 * 2026-12-08 지원금 화면을 /support 에서 /benefits 로 옮겼다(/support 는 고객센터 자리).
 * 카카오 알림 · 앱 푸시 · 즐겨찾기에 남은 옛 주소를 같은 화면의 새 주소로 넘긴다(검색어 · UTM 그대로).
 * - 상세 · 결과(/support/…): 영구(308).
 * - /support 첫 화면은 고객센터다. 다만 진단을 곧바로 시작하던 옛 주소(/support?start=1)만 지원금으로 넘긴다.
 */
function legacySupportRedirect(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const legacyStart = pathname === "/support" && searchParams.has("start");
  if (!legacyStart && !pathname.startsWith("/support/")) return null;
  const url = request.nextUrl.clone();
  url.pathname = `/benefits${pathname.slice("/support".length)}`;
  return NextResponse.redirect(url, 308);
}

/**
 * 사장님께 보내는 짧은 주소(/biz, /biz/…)를 사장님 공간(/employer)으로 넘긴다(검색어 · UTM 그대로).
 * 나중에 사장님 공간을 하위 도메인으로 옮기면 여기만 바꾸면 되도록 임시(307)로 둔다.
 */
function bizShortRedirect(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname !== "/biz" && !pathname.startsWith("/biz/")) return null;
  const url = request.nextUrl.clone();
  url.pathname = `/employer${pathname.slice("/biz".length)}`;
  return NextResponse.redirect(url, 307);
}

export const config = {
  matcher: [
    // api/track(화면 · 누름 기록)은 세션을 갱신하지 않게 뺀다 — 기록 요청 때문에 로그아웃 직후 쿠키가 되살아나지 않게.
    // api/jobs/map(일자리 지도, 로그인 불필요)은 공용 캐시(s-maxage)에 담기므로 세션 쿠키가 응답에 붙지 않게 뺀다.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|api/track|api/jobs/map|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
