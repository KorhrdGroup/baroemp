import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { captureAcquisitionTouch } from "@/lib/acquisition/acquisition-cookies";
import { buildLoginRedirectUrl, isAdminPath, isAuthPath, isProtectedPath, loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { getSupabaseAnonKey, getSupabaseUrl, hasPublicSupabaseConfig } from "@/lib/supabase/env";
import { PRINT_LINK_HOST } from "@/lib/print-link/print-origin";
import { SITE_ORIGIN } from "@/lib/site-config";
import { crawlerJobsRoute } from "@/lib/seo/crawler-jobs";
import { REQUEST_PATH_HEADER } from "@/lib/consent/request-path";
import { HOME_AB_COOKIE, HOME_AB_MAX_AGE, homeAbShareOfB, nextHomeAbCookie } from "@/lib/experiments/home-ab";

/**
 * Next.js 16 Proxy (구 middleware).
 *
 * 이 파일은 "낙관적(optimistic) 검사"만 수행한다:
 * - Supabase 세션 쿠키를 갱신하고 로그인 여부를 본다 (auth.getClaims(), 현지 JWT 검증).
 * - 로그인 필요 Route(/assessment, /jobs, /benefits, /mypage)에 비로그인 접근 시 /login?next=로 리다이렉트.
 *   단 앱(UA 에 BaroJobApp)은 지원금 상세(/benefits/{id}) · 공고 상세(/jobs/{id})를 손님에게 연다 — isProtectedPath 의 app 예외,
 *   공개 여부(비공개 제도 · 숨긴 공고)는 페이지가 거른다.
 * - 관리자 Route(/admin/**)는 "로그인 여부"까지만 여기서 걸러내고, 실제 role 검사는
 *   각 페이지의 Server Component(requireAdmin())에서 DB를 조회해 수행한다
 *   (Next.js 공식 가이드: Proxy에서 DB 조회를 하지 않는다).
 * - 로그인 상태로 /login, /signup 접근 시 next 파라미터 또는 기본 페이지로 되돌린다.
 * - 유입 정보(광고 꼬리표 · 앞에 보던 사이트)를 first/last-touch 쿠키에 캡처한다 (회원가입 시 user_acquisition에 반영).
 * - 앱으로 홈(/)을 열면 홈 A/B 그룹을 정해 쿠키에 남긴다 (lib/experiments/home-ab.ts).
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  // 지금 경로를 화면 쪽에 넘긴다 — (site)/layout 이 필수 동의 화면(/consent)으로 보낼 때 돌아올 곳으로 쓴다. 바깥에서 보낸 같은 머리글은 덮어쓴다.
  request.headers.set(REQUEST_PATH_HEADER, `${pathname}${request.nextUrl.search}`);
  // 홈 A/B: 응답을 만들기 전에 요청 쿠키부터 바꿔, 처음 연 그 화면부터 뽑힌 홈이 보이게 한다.
  const homeAb = applyHomeAb(request);
  // 유입 경로도 같은 방식: 같은 요청의 활동 기록부터 이 값을 읽고, 로그인 화면 등으로 넘기는 응답에도 쿠키를 붙인다.
  const acquisition = captureAcquisitionTouch(request);
  const redirectTo = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    acquisition?.(redirect);
    return redirect;
  };
  let response = NextResponse.next({ request });

  const legacy = legacySupportRedirect(request);
  if (legacy) return legacy;

  const printHost = printHostRedirect(request);
  if (printHost) return printHost;

  const crawler = crawlerJobsResponse(request);
  if (crawler) return crawler;

  if (!hasPublicSupabaseConfig()) {
    // Supabase 환경변수가 없는 개발 초기 상태 - Auth 검사를 건너뛴다 (Mock Mode 호환).
    acquisition?.(response);
    homeAb?.(response);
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

  const app = (request.headers.get("user-agent") ?? "").includes("BaroJobApp");
  if (isProtectedPath(pathname, { app }) && !user) {
    return redirectTo(buildLoginRedirectUrl(pathname, request.nextUrl.search, request.url));
  }

  if (isAdminPath(pathname) && !user) {
    return redirectTo(buildLoginRedirectUrl(pathname, request.nextUrl.search, request.url));
  }

  /*
    로그인 화면에서 내보낼 때만 Auth 서버로 한 번 더 확인한다. 서버에서 이미 끝난 세션(다른 곳에서 로그아웃,
    비밀번호 변경 등)도 JWT 서명은 만료 전까지 유효해 getClaims() 는 로그인으로 본다. 그대로 /mypage 로
    보내면 페이지의 getUser() 는 비로그인으로 보고 다시 /login 으로 보내 무한 반복된다.
    getUser() 가 실패하면 쿠키도 지워진다(setAll).
  */
  if (isAuthPath(pathname) && user && !(await supabase.auth.getUser()).data.user) {
    acquisition?.(response);
    homeAb?.(response);
    return response;
  }

  if (isAuthPath(pathname) && user) {
    // 화면 쪽과 같은 검사를 쓴다. "/\\evil.com" · "/%09/evil.com" 처럼 브라우저가 바깥 주소로 읽는 값을 막는다.
    const target = sanitizeNextPath(request.nextUrl.searchParams.get("next"), loginLandingPath(request.headers.get("user-agent")));
    return redirectTo(new URL(target, request.url));
  }

  acquisition?.(response);
  homeAb?.(response);
  return response;
}

/**
 * 앱 홈 A/B 그룹. 앱(UA 에 BaroJobApp)으로 홈(/)을 열 때만 본다.
 * 쿠키를 바꿔야 하면 요청 쿠키를 지금 바꾸고(같은 요청의 화면이 읽는다), 응답에 같은 값을 붙이는 함수를 돌려준다.
 */
function applyHomeAb(request: NextRequest): ((response: NextResponse) => void) | null {
  if (request.nextUrl.pathname !== "/") return null;
  if (!(request.headers.get("user-agent") ?? "").includes("BaroJobApp")) return null;
  const next = nextHomeAbCookie(request.cookies.get(HOME_AB_COOKIE)?.value, request.nextUrl.searchParams.get("ab"), homeAbShareOfB());
  if (next === "keep") return null;
  if (next === null) {
    request.cookies.delete(HOME_AB_COOKIE);
    return (response) => response.cookies.delete(HOME_AB_COOKIE);
  }
  request.cookies.set(HOME_AB_COOKIE, next);
  // 브라우저 쪽 기록(ui-event-tracker)이 읽어야 해서 httpOnly 를 켜지 않는다. 그룹 이름일 뿐 개인 정보는 없다.
  return (response) => response.cookies.set(HOME_AB_COOKIE, next, { path: "/", maxAge: HOME_AB_MAX_AGE, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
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
 * 검색 로봇이 일자리 목록(/jobs)을 열면 자리표시 화면(jobs/loading.tsx)이 없는 같은 화면(/jobs-crawler)을 준다.
 * loading.tsx 가 있으면 공고 목록이 <div hidden> 에 담겨 뒤따라 나가고 스크립트가 끼워 넣는다 — 스크립트를 안 돌리는 로봇에게는
 * 회색 자리표시만 보였다(12-24 점검). 내용은 사람 화면과 같고(같은 컴포넌트) 보내는 방식만 다르다. 사람 화면은 그대로다.
 * 안쪽 주소를 직접 열면 /jobs 로 넘긴다(같은 내용이 두 주소로 잡히지 않게).
 */
function crawlerJobsResponse(request: NextRequest) {
  const route = crawlerJobsRoute(request.nextUrl.pathname, request.headers.get("user-agent"));
  if (!route) return null;
  const url = request.nextUrl.clone();
  url.pathname = route.pathname;
  return route.type === "redirect" ? NextResponse.redirect(url, 308) : NextResponse.rewrite(url, { request });
}

/**
 * 앱 "PDF로 저장"의 인쇄 주소 전용 도메인(pdf.job24.co.kr, lib/print-link/print-origin.ts)에서는 인쇄 화면(/print/…)만 연다.
 * 나머지 주소는 같은 경로의 www 로 넘긴다 — 사이트 전체 사본이 그 도메인으로 검색에 잡히지 않게.
 * /print/… 은 로그인 검사가 없다(보호 경로가 아니다). 주소 속 토큰이 회원 · 문서 · 만료를 증명한다(src/app/print/[token]).
 */
function printHostRedirect(request: NextRequest) {
  // 개발 서버의 nextUrl 은 Host 머리글을 따르지 않아(localhost) 머리글로 본다. Vercel 은 Host 에 접속 도메인을 그대로 준다
  const host = (request.headers.get("host") ?? request.nextUrl.host).toLowerCase();
  if (host !== PRINT_LINK_HOST) return null;
  if (request.nextUrl.pathname.startsWith("/print/")) return null;
  return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, SITE_ORIGIN), 308);
}

export const config = {
  matcher: [
    // api/track(화면 · 누름 기록)은 세션을 갱신하지 않게 뺀다 — 기록 요청 때문에 로그아웃 직후 쿠키가 되살아나지 않게.
    // api/jobs/map(일자리 지도, 로그인 불필요)은 공용 캐시(s-maxage)에 담기므로 세션 쿠키가 응답에 붙지 않게 뺀다.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|api/track|api/jobs/map|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
