import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { AppRole } from "@/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ADMIN_ROLES, STAFF_ROLES } from "./roles";

/**
 * isAdminRole/isStaffRole은 Client Component에서도 안전하게 써야 하므로 ./roles로 분리했다.
 * 기존 호출부(`from "@/lib/auth/session"`)가 계속 동작하도록 여기서 re-export한다.
 */
export { isAdminRole, isStaffRole } from "./roles";

export interface CurrentUser {
  id: string;
  email?: string;
  name?: string;
  role: AppRole;
  emailConfirmedAt?: string | null;
  /**
   * 소셜로 가입한 회원의 로그인 방식(카카오 · 네이버 · 애플). 소셜 가입 때 auth user_metadata.social_provider 에 남긴 값
   * (lib/auth/social-oauth.ts signInWithSocialProfile). 이메일 · 휴대폰 회원은 없다. 화면 표시(앱 마이 인사)에만 쓴다.
   */
  socialProvider?: "kakao" | "naver" | "apple";
  /**
   * 소셜 회원이 카카오 · 네이버에서 받아 온 확인된 메일(auth app_metadata.provider_email, 로그인 때 갱신 · 12-11).
   * 소셜 회원의 email 은 합성 주소(…@social.baroemp.app)라 메일을 받을 수 없다. 회원이 고칠 수 없는 값이라 "내 메일로 보내기"에 쓴다.
   */
  providerEmail?: string;
  /** 회원이 확인 번호로 확인한 받을 메일(auth app_metadata.mail_email, 12-11 이력서 "내 메일로 보내기"). 서비스 키로만 바뀐다 */
  mailEmail?: string;
  /**
   * 이용약관 동의 시각(profiles.terms_agreed_at, 0121). null = 아직 동의 안 함 → (site) 화면을 열면 /consent 로 보낸다.
   * undefined = 칸을 못 읽음(0121 적용 전 · Mock 세션) — 동의 화면으로 보내지 않는다(lib/consent/consent-gate.ts).
   */
  termsAgreedAt?: string | null;
  /** 위치기반서비스 이용약관 동의 시각(profiles.location_consent_at, 0121). null = 미동의 · 철회, undefined = 칸을 못 읽음. */
  locationConsentAt?: string | null;
}

const SOCIAL_PROVIDERS = ["kakao", "naver", "apple"] as const;

/**
 * 현재 로그인 사용자를 조회한다 (DAL - Data Access Layer).
 *
 * - Supabase Auth 세션(쿠키)에서 auth.getUser()로 사용자를 확인한다 (JWT 검증, stale 쿠키 아님).
 * - profiles 조회는 authenticated 클라이언트로 수행한다 (RLS: auth.uid() = id 정책이 실제로 적용됨).
 * - React cache()로 한 요청(render pass) 내 중복 조회를 방지한다.
 *
 * 이 함수는 절대 client-supplied userId를 신뢰하지 않는다 - 오직 세션 쿠키만 신뢰한다.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    // Mock Mode: Supabase 미설정 개발 환경에서는 가짜 세션 쿠키로 로그인 상태를 흉내낸다.
    const { readMockSessionUser } = await import("./mock-session");
    return readMockSessionUser();
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;

  /*
    동의 칸(0121)도 같은 한 번의 읽기에 붙인다 — 레이아웃이 동의 화면으로 보낼지 정할 때 따로 묻지 않게.
    0121 적용 전이면 칸이 없어(42703) 이름 · 역할만 다시 읽는다(동의 칸은 undefined = 못 읽음).
  */
  const withConsent = await supabase
    .from("profiles")
    .select("name, role, terms_agreed_at, location_consent_at")
    .eq("id", user.id)
    .maybeSingle();
  const consentColumnsMissing = withConsent.error?.code === "42703";
  const profile = consentColumnsMissing
    ? (await supabase.from("profiles").select("name, role").eq("id", user.id).maybeSingle()).data
    : withConsent.data;
  const consentRow = consentColumnsMissing || withConsent.error || !withConsent.data ? null : (withConsent.data as Record<string, unknown>);

  return {
    id: user.id,
    email: user.email ?? undefined,
    name: (profile?.name as string | null) ?? undefined,
    role: (profile?.role as AppRole | undefined) ?? "USER",
    emailConfirmedAt: user.email_confirmed_at ?? null,
    socialProvider: SOCIAL_PROVIDERS.find((p) => p === user.user_metadata?.social_provider),
    // app_metadata 만 읽는다(서비스 키로만 바뀐다). user_metadata 는 회원이 스스로 고칠 수 있다
    providerEmail: typeof user.app_metadata?.provider_email === "string" ? user.app_metadata.provider_email : undefined,
    mailEmail: typeof user.app_metadata?.mail_email === "string" ? user.app_metadata.mail_email : undefined,
    termsAgreedAt: consentRow ? ((consentRow.terms_agreed_at as string | null) ?? null) : undefined,
    locationConsentAt: consentRow ? ((consentRow.location_consent_at as string | null) ?? null) : undefined,
  };
});

/**
 * Server Action(찜, 프로필 수정 등)에서 사용. 페이지 리다이렉트가 아니라 에러를 던진다
 * (Server Action은 네비게이션이 아니므로 redirect()가 적절하지 않다).
 * 클라이언트가 임의의 userId를 파라미터로 넘겨 다른 사용자의 데이터를 조작/조회하는 것을 막기 위해
 * 모든 회원 전용 Server Action은 userId를 파라미터로 받지 않고 이 함수로 세션에서 직접 도출해야 한다.
 */
export async function requireSessionUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("로그인이 필요합니다.");
  return user;
}

/** 보호 Route에서 사용. 비로그인 시 /login?next=로 리다이렉트한다 (Server Component 전용). */
export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    const suffix = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
    redirect(`/login${suffix}`);
  }
  return user;
}

/**
 * 관리자 Route Server Guard. 반드시 실제 DB role을 조회해서 검사한다 (Client 메뉴 숨김만으로 처리하지 않음).
 * - 비로그인: /login으로 리다이렉트
 * - ADMIN/SUPER_ADMIN이 아닌 로그인 사용자(USER 포함): null을 반환 (호출부인 admin/layout.tsx가
 *   같은 /admin/** 트리 내부로 redirect하면 무한 루프가 생기므로, 여기서는 redirect하지 않고
 *   "권한 없음" 상태를 그대로 반환해 레이아웃이 안내 화면을 렌더링하게 한다).
 */
export async function requireAdmin(nextPath?: string): Promise<CurrentUser | null> {
  const user = await requireUser(nextPath);
  if (!ADMIN_ROLES.includes(user.role)) {
    return null;
  }
  return user;
}

/** ADMIN/SUPER_ADMIN/CONSULTANT까지 허용하는 "staff" 검사 (현재는 admin과 동일 범위로 제한, 필요 시 세분화). */
export async function requireStaff(nextPath?: string): Promise<CurrentUser | null> {
  const user = await requireUser(nextPath);
  if (!STAFF_ROLES.includes(user.role)) {
    return null;
  }
  return user;
}
