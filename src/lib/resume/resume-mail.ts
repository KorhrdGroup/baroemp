/*
  "내 메일로 보내기" 순수 함수(서버 · 테스트 둘 다 쓴다). 보내는 곳은 services/resume-mail.service.ts.
  메일 제목 · 본문은 오피스가 고정 양식으로 만든다(바로취업은 받는 주소 · 이름 · PDF 만 넘긴다) — 열쇠가 새도 마음대로 쓴 메일을 못 보내게.
*/

/** 오피스로 넘길 수 있는 PDF 상한(바이트). 오피스 상한과 같다(base64 로 바뀌어도 Vercel 요청 상한 4.5MB 안) */
export const RESUME_PDF_MAX_BYTES = 3 * 1024 * 1024;

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
/** 실제로 없는 주소(테스트 · 데모 계정 …@baro.local 등) — 보내면 반송이 관리자 메일함에 쌓인다 */
const FAKE_DOMAIN = /\.(local|test|invalid|example|localhost)$/i;

/** 소셜 · 휴대폰 가입 회원에게 우리가 만들어 준 로그인용 주소(메일을 받지 못한다) — lib/auth/social-oauth isSyntheticEmail 과 같다 */
const SYNTHETIC = /@(social|member)\.baroemp\.app$/i;

function usable(email: string | null | undefined): string | null {
  const e = (email ?? "").trim();
  if (!e || e.length > 254 || !EMAIL.test(e) || FAKE_DOMAIN.test(e) || SYNTHETIC.test(e)) return null;
  return e;
}

/**
 * 받는 주소: 회원이 고칠 수 없는 메일만 — 이메일 가입 회원은 로그인 메일, 소셜 회원은 카카오 · 네이버 · 애플이 준 메일(provider_email).
 * 이력서 기본정보 · 프로필의 이메일은 회원이 마음대로 적는 칸이라 쓰지 않는다(남의 주소로 회사 메일 스팸 막기 — 12-11 Opus 리뷰).
 * 없거나 받을 수 없는 주소면 null → 화면은 "PDF로 저장"만.
 */
export function resumeMailRecipient(user: { email?: string | null; providerEmail?: string | null } | null | undefined): string | null {
  if (!user) return null;
  return usable(user.email) ?? usable(user.providerEmail);
}

/** 오피스의 이력서 메일 통로. OFFICE_RESUME_MAIL_URL, 없으면 OFFICE_BARO_POINTS_URL 과 같은 곳의 /api/baro/resume-mail */
export function officeResumeMailUrl(env: Record<string, string | undefined>): string | null {
  const direct = env.OFFICE_RESUME_MAIL_URL?.trim();
  if (direct) return direct;
  const points = env.OFFICE_BARO_POINTS_URL?.trim();
  if (!points) return null;
  try {
    return `${new URL(points).origin}/api/baro/resume-mail`;
  } catch {
    return null;
  }
}

const FONT_HOSTS = new Set(["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"]);

/** PDF 를 찍는 서버 크롬이 불러도 되는 주소: 인쇄 화면(같은 곳) · 글꼴 · 우리 Supabase 저장소 · data: */
export function isAllowedPdfRequest(url: string, opts: { printOrigin: string; supabaseUrl?: string }): boolean {
  if (url.startsWith("data:") || url.startsWith("blob:")) return true;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.origin === new URL(opts.printOrigin).origin) return true;
  if (u.protocol !== "https:") return false;
  if (FONT_HOSTS.has(u.hostname)) return true;
  if (opts.supabaseUrl) {
    try {
      if (u.origin === new URL(opts.supabaseUrl).origin && u.pathname.startsWith("/storage/")) return true;
    } catch {
      /* 주소가 틀리면 저장소는 막는다 */
    }
  }
  return false;
}
