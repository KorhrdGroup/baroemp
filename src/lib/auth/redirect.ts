/**
 * `next` 파라미터 보안 검증.
 *
 * 반드시 내부 라우트(`/`로 시작)만 허용한다.
 * `//evil.com`, `https://evil.com`, `/\evil.com` 같은 프로토콜 상대/외부 URL은 모두 차단한다.
 */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
/** 경로 우회(역슬래시)와 마크업/속성 이탈에 쓰이는 문자 */
const UNSAFE_CHARS = /[\\<>"']/;

export function sanitizeNextPath(next: string | null | undefined, fallback = "/mypage"): string {
  if (!next) return fallback;

  /*
   * 받은 값과 한 번 더 푼 값을 둘 다 검사하고, 돌려줄 때는 받은 값을 그대로 쓴다.
   * (풀린 값을 돌려주면 검색어 속 %26(&) · %23(#) 이 진짜 & · # 로 바뀌어 주소가 망가진다.)
   * 예전에는 ASCII 화이트리스트로 걸렀는데, next에 한글이 들어오면
   * (예: /jobs?keyword=요양) 통째로 fallback으로 떨어져 로그인 후 엉뚱한 곳으로 갔다.
   * 허용 문자를 열거하는 대신 위험한 문자만 막는다.
   */
  let decoded: string;
  try {
    decoded = decodeURIComponent(next);
  } catch {
    // "100%" 처럼 통째로 풀 수 없는 값도 풀 수 있는 %XX 는 풀어서 검사한다
    // (끝에 % 하나만 붙여 두 번째 검사를 건너뛰지 못하게).
    decoded = next.replace(/%[0-9a-f]{2}/gi, (m) => String.fromCharCode(parseInt(m.slice(1), 16)));
  }
  return isSafeInternalPath(next) && isSafeInternalPath(decoded) ? next : fallback;
}

function isSafeInternalPath(value: string): boolean {
  if (!value.startsWith("/")) return false;
  // "//evil.com" 또는 "/\evil.com" 같은 프로토콜 상대 URL 차단
  if (value.startsWith("//") || value.startsWith("/\\")) return false;
  if (CONTROL_CHARS.test(value) || UNSAFE_CHARS.test(value)) return false;
  // "/..//evil.com" 처럼 정리하면 "//" 로 시작하거나 바깥 주소가 되는 값 차단
  try {
    const url = new URL(value, "http://internal.invalid");
    return url.origin === "http://internal.invalid" && !url.pathname.startsWith("//");
  } catch {
    return false;
  }
}

/**
 * 로그인(가입) 뒤 따로 갈 곳이 없을 때 가는 곳. 앱은 홈(다음 할 일 · 오늘의 추천이 다 모여 있다), 웹은 마이페이지.
 * 앱인지는 웹뷰 User-Agent 끝의 "BaroJobApp" 표시로 본다(lib/app-shell/is-app.ts 와 같은 기준).
 */
export function loginLandingPath(userAgent: string | null | undefined): string {
  return isAppUserAgent(userAgent) ? "/" : "/mypage";
}

/** 바로취업 앱 웹뷰의 User-Agent 인지("BaroJobApp" 표시, lib/app-shell/is-app.ts 와 같은 기준) */
export function isAppUserAgent(userAgent: string | null | undefined): boolean {
  return Boolean(userAgent?.includes("BaroJobApp"));
}

/**
 * 로그인한 회원이 마지막에 있던 공간("employer" | "seeker"). proxy 가 화면을 열 때마다 적어 두고,
 * 다음 로그인 때 afterLoginPath 가 그 공간으로 보낸다(주소가 곧 모드 - /employer 아래면 사장님).
 */
export const LAST_SPACE_COOKIE = "baro_space";

/** 로그인 뒤 되돌아가지 않는 곳: 로그인 · 가입 · 계정 찾기 화면과 로그인 처리 주소(다시 로그인으로 돌고 돌지 않게) */
const NO_RETURN_PATH = /^\/(?:login|signup|find-id|find-password|auth|api)(?:[/?#]|$)/;

/**
 * 로그인(가입) 뒤 갈 곳. 앱 요청이고 next 가 있으면(앱 로그인 시트 · 로그인이 필요한 화면에서 넘어온 "보던 화면") 그 화면으로,
 * 웹이거나 next 가 없으면 지금 규칙 그대로(웹 마이페이지 · 앱 홈 — 운영 결정 #112 · 250a4d5).
 * next 는 sanitizeNextPath 로 우리 사이트 안 주소만 받는다(바깥 주소 · //evil.com 등은 기본 자리로).
 */
export function afterLoginPath(userAgent: string | null | undefined, next: string | null | undefined, lastSpace?: string | null): string {
  // 웹에서 마지막에 사장님 공간에 있던 회원은 기본 자리도 사장님 보드다(LAST_SPACE_COOKIE).
  const landing = !isAppUserAgent(userAgent) && lastSpace === "employer" ? "/employer" : loginLandingPath(userAgent);
  if (!next) return landing;
  const safe = sanitizeNextPath(next, landing);
  // 웹은 마이페이지가 기본이지만, 사장님 보드로 가려다 로그인한 사장님은 보드로 돌려보낸다(구직자 마이페이지에서 입구를 다시 찾지 않게).
  if (!isAppUserAgent(userAgent) && !isEmployerPath(safe)) return landing;
  return NO_RETURN_PATH.test(safe) || NO_RETURN_PATH.test(normalizedPath(safe)) ? landing : safe;
}

/** 사장님 보드 주소(/employer 와 그 아래)인지. 로그인 · 가입 뒤 웹에서도 그대로 돌아가고, 구직자 온보딩을 건너뛴다. */
export function isEmployerPath(path: string | null | undefined): boolean {
  if (!path) return false;
  const p = normalizedPath(path);
  return p === "/employer" || p.startsWith("/employer/");
}

/** 브라우저가 실제로 갈 경로("/./login" · "/jobs/../login" · "/%6Cogin" → "/login"). 깨진 % 가 섞여도 풀 수 있는 %XX 만 푼다 */
function normalizedPath(path: string): string {
  let pathname = path;
  try {
    pathname = new URL(path, "https://x.invalid").pathname;
  } catch {
    /* 그대로 */
  }
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname.replace(/%[0-9a-f]{2}/gi, (m) => {
      try {
        return decodeURIComponent(m);
      } catch {
        return m;
      }
    });
  }
}

/**
 * 이번에 처음 가입한 소셜 회원: 온보딩을 한 번 권하고, 끝나면 로그인 뒤 가는 곳으로.
 * next = 온보딩을 마친 뒤 갈 곳(afterLoginPath 로 고른 값). 없으면 로그인 뒤 가는 곳.
 */
export function newMemberLandingPath(userAgent: string | null | undefined, next?: string): string {
  // 사장님 보드로 가려다 가입한 분께는 구직자 취업 프로필 질문을 건너뛰고 바로 사장님 인증으로 보낸다.
  if (next && isEmployerPath(next)) return next;
  const landing = loginLandingPath(userAgent);
  const after = next && next !== landing ? encodeURIComponent(next) : landing;
  return `/onboarding/profile?welcome=1&consent=1&next=${after}`;
}

export const PROTECTED_ROUTE_PREFIXES = [
  "/assessment",
  "/jobs",
  "/benefits",
  "/mypage",
  "/resume",
  "/cover-letter",
  "/employer",
] as const;

export const ADMIN_ROUTE_PREFIX = "/admin";

export const AUTH_ROUTE_PATHS = ["/login", "/signup", "/find-id", "/find-password"] as const;

/**
 * 보호 접두사에 속하지만 비로그인도 볼 수 있는 경로.
 * 소개 화면까지 막으면 서비스가 무엇인지 확인할 방법이 없어 유입이 끊긴다.
 * 실제 시작(세션 생성)은 각 페이지에서 여전히 로그인을 요구한다.
 *
 * /jobs 는 목록 첫 화면까지 열어 둔다 - 어떤 공고가 있는지 못 보면 가입할 이유도 생기지 않는다.
 * 공고 상세(/jobs/{id})와 두 번째 쪽부터는 페이지에서 다시 로그인을 요구한다.
 * 일자리 지도(/jobs/map)도 목록 첫 화면처럼 둘러보는 곳이라 열어 둔다(지도에서 공고를 열면 상세가 로그인을 요구한다).
 * 사장님 보드 첫 화면(/employer)은 로그인 전에는 사장님 보드 소개를 보여 준다(공고 쓰기 · 지원자 등 아래 주소는 그대로 막는다).
 */
const PUBLIC_LANDING_PATHS: readonly string[] = ["/assessment", "/benefits", "/jobs", "/jobs/map", "/employer"];

export function isProtectedPath(pathname: string): boolean {
  if (PUBLIC_LANDING_PATHS.includes(pathname)) return false;
  return PROTECTED_ROUTE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_ROUTE_PREFIX || pathname.startsWith(`${ADMIN_ROUTE_PREFIX}/`);
}

export function isAuthPath(pathname: string): boolean {
  return AUTH_ROUTE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function buildLoginRedirectUrl(pathname: string, search: string, base: string | URL): URL {
  const url = new URL("/login", base);
  const next = `${pathname}${search ?? ""}`;
  url.searchParams.set("next", next);
  return url;
}
