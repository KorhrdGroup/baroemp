/**
 * 유입 경로 이름과 판별 규칙. 프록시(방문 기록) · 가입 질문 · 관리자 화면이 함께 쓴다.
 * 서버 전용 코드가 없어야 한다(화면 컴포넌트 · node:test 에서도 불러온다).
 */

/** 가입 직후 "어떻게 알고 오셨어요?" 선택지. code 는 광고 꼬리표(utm_source)와 같은 이름을 써서 통계에서 한 줄로 합쳐진다. */
export const SIGNUP_SOURCE_OPTIONS = [
  { code: "naver", label: "네이버 검색" },
  { code: "naver_cafe", label: "네이버 카페 · 블로그" },
  { code: "referral", label: "가족 · 지인 소개" },
  { code: "kakao", label: "카카오톡" },
  { code: "youtube", label: "유튜브" },
  { code: "instagram", label: "인스타그램 · 페이스북" },
  { code: "daangn", label: "당근" },
  { code: "app_store", label: "앱 스토어 검색" },
  { code: "company", label: "한평생 상담 · 안내" },
  { code: "etc", label: "기타" },
] as const;

export type SignupSource = (typeof SIGNUP_SOURCE_OPTIONS)[number]["code"];

export function isSignupSource(value: unknown): value is SignupSource {
  return typeof value === "string" && SIGNUP_SOURCE_OPTIONS.some((o) => o.code === value);
}

/** 로그인하고 돌아오는 주소. 유입이 아니라 우리 로그인 과정이다. */
const AUTH_HOSTS = new Set(["kauth.kakao.com", "accounts.kakao.com", "logins.daum.net", "nid.naver.com", "appleid.apple.com", "idmsa.apple.com"]);

/** 앞에서부터 맞춰 본다(play.google.com 이 google 보다, cafe.naver.com 이 naver 보다 먼저). */
const HOST_CHANNELS: [RegExp, string, "organic" | "referral"][] = [
  [/^(?:apps\.apple\.com|play\.google\.com)$/, "app_store", "referral"],
  [/(?:^|\.)mail\.(?:naver\.com|google\.com|daum\.net|kakao\.com)$/, "email", "referral"],
  [/(?:^|\.)(?:cafe|blog)\.naver\.com$/, "naver_cafe", "referral"],
  [/(?:^|\.)naver\.com$/, "naver", "organic"],
  [/(?:^|\.)google\.(?:com|co\.[a-z]{2}|[a-z]{2})$/, "google", "organic"],
  [/(?:^|\.)daum\.net$/, "daum", "organic"],
  [/(?:^|\.)bing\.com$/, "bing", "organic"],
  [/(?:^|\.)(?:youtube\.com|youtu\.be)$/, "youtube", "referral"],
  [/(?:^|\.)instagram\.com$/, "instagram", "referral"],
  [/(?:^|\.)facebook\.com$/, "facebook", "referral"],
  [/(?:^|\.)kakao\.com$/, "kakao", "referral"],
  [/(?:^|\.)(?:daangn|karrotmarket)\.com$/, "daangn", "referral"],
  [/(?:^|\.)(?:chatgpt|openai)\.com$/, "chatgpt.com", "referral"],
];

/**
 * 바로 앞에 보던 사이트 주소 → 경로. 우리 사이트 · 로그인 화면 · 알 수 없는 모양이면 null.
 * 전체 주소에는 검색어 같은 남의 입력이 섞일 수 있어 사이트 이름(host)만 쓴다.
 */
export function channelFromReferrer(
  referer: string | null | undefined,
  ownHost: string | null | undefined,
): { source: string; medium: "organic" | "referral"; host: string } | null {
  if (!referer) return null;
  let url: URL;
  try {
    url = new URL(referer);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const own = (ownHost ?? "").toLowerCase().split(":")[0];
  if (!host.includes(".") || host === own || host === "job24.co.kr" || host.endsWith(".job24.co.kr")) return null;
  if (/^[\d.]+$/.test(host) || AUTH_HOSTS.has(host)) return null;
  for (const [pattern, source, medium] of HOST_CHANNELS) if (pattern.test(host)) return { source, medium, host };
  return { source: host.replace(/^www\./, "").slice(0, 100), medium: "referral", host };
}
