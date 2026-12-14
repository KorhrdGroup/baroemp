"use server";

import { relinkPushToken } from "@/lib/push/link";
import { redirect, RedirectType } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSmsProvider } from "@/lib/sms";
import { afterLoginPath, loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { validateSignup } from "./signup-validation";
import { readSignupConsents } from "./signup-consents";
import { grantAiConsent } from "@/features/ai-consent/ai-consent.server";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { TERMS_VERSION, consentRedirectPath, needsTermsConsent } from "@/lib/consent/consent-gate";
import { normalizePhone, phoneMatchCandidates } from "@/lib/utils/phone";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { ensureUserProfile, applyAcquisitionTouch } from "@/services/auth-identity.service";
import { linkAnonymousCareraDataToUserSafe } from "./anonymous-merge";
import { isFreshTestEmail } from "@/lib/auth/fresh-test-account";
import { recreateFreshTestAccount } from "@/services/fresh-test-account.service";
import { readAcquisitionCookiesServer } from "@/lib/acquisition/acquisition-cookies";

/** 로그인 뒤 가는 곳(앱은 홈, 웹은 마이페이지) */
async function landingPath(): Promise<string> {
  return loginLandingPath((await headers()).get("user-agent"));
}

export interface AuthFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  message?: string;
}

/**
 * 이메일 미입력 회원의 내부 식별용 합성 이메일.
 * 실제 메일 발송 대상이 아니며, 전화번호 로그인 시 이 주소로 매핑된다.
 */
function syntheticEmailFromPhone(phoneDigits: string): string {
  return `p${phoneDigits}@member.baroemp.app`;
}

function extractPhoneDigits(input: string): string | null {
  const digits = input.replace(/[^0-9]/g, "");
  return /^01[016789][0-9]{7,8}$/.test(digits) ? digits : null;
}

async function getAnonymousIdFromCookie(): Promise<string | undefined> {
  const store = await cookies();
  return store.get("baro_anonymous_id")?.value || undefined;
}

/** 로그인/회원가입 성공 직후 공통 마무리 작업: anonymous 데이터 병합. last_active_at 은 활동 기록이 쌓일 때 DB 트리거(0103)가 채운다. */
async function afterAuthSuccess(userId: string): Promise<void> {
  // 앱이면 이 기기의 푸시 알림을 방금 로그인한 회원으로 잇는다.
  await relinkPushToken(userId);
  const anonymousId = await getAnonymousIdFromCookie();
  if (anonymousId) {
    await linkAnonymousCareraDataToUserSafe(anonymousId, userId);
  }
}

/**
 * 가입 화면에서 체크한 AI 국외 이전 동의를 저장한다. 실패해도 가입은 막지 않는다 —
 * 동의가 안 적히면 AI 기능을 처음 쓸 때 동의 창이 다시 물으므로, 동의 없이 밖으로 나가는 일은 없다.
 */
async function saveSignupAiConsent(userId: string): Promise<void> {
  try {
    await grantAiConsent(userId, { source: "signup" });
  } catch (error) {
    console.error("[signup] AI 동의 저장 실패", error instanceof Error ? error.message : error);
  }
}

/**
 * 가입 화면에서 체크한 [필수] 이용약관 · 개인정보 수집·이용 동의를 새 칸(0121)에 적는다.
 * 실패해도 가입은 막지 않는다 — 이용약관 동의가 안 적히면 사이트를 열 때 필수 동의 화면(/consent)이 다시 묻는다.
 * (기존 privacy_consent_at 은 user_metadata · ensureUserProfile 로 예전처럼 적힌다.)
 */
async function saveSignupAgreements(userId: string, agreedAt: string): Promise<void> {
  try {
    await getProfileRepository().update(userId, {
      termsAgreedAt: agreedAt,
      termsVersion: TERMS_VERSION,
      privacyAgreedAt: agreedAt,
    });
  } catch (error) {
    console.error("[signup] 약관 동의 저장 실패", error instanceof Error ? error.message : error);
  }
}

export interface SignUpFormState extends AuthFormState {
  emailConfirmationRequired?: boolean;
}

export async function signUpAction(_prev: SignUpFormState, formData: FormData): Promise<SignUpFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  // [선택] AI 국외 이전 동의는 다른 동의와 따로 받는 선택 항목이라 가입 검증에 넣지 않는다(거부해도 가입된다).
  const {
    terms: termsConsent,
    privacy: privacyConsent,
    marketing: marketingConsent,
    ai: aiConsent,
  } = readSignupConsents((key) => formData.get(key));
  const next = sanitizeNextPath(String(formData.get("next") ?? ""), await landingPath());

  // 클라이언트 폼과 같은 규칙을 쓴다 (signup-validation).
  // 화면에서 막혔는데 서버는 통과하거나 그 반대인 상황을 만들지 않기 위해서다.
  const fieldErrors = validateSignup({
    name,
    email,
    password,
    passwordConfirm,
    phone: phoneRaw,
    termsConsent,
    privacyConsent,
  });

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors };
  }

  // 화면에서 휴대폰 인증을 마쳤는지 서버에서 다시 확인한다 (클라이언트 우회 방지).
  // SMS 미설정 개발 환경에서는 인증 없이 가입을 막지 않기 위해 provider 유무로 판단한다.
  const phoneVerificationId = String(formData.get("phoneVerificationId") ?? "");
  const smsEnabled = getSmsProvider() !== null && process.env.NODE_ENV === "production";
  if (smsEnabled) {
    const { consumePhoneVerification } = await import("@/services/phone-verification.service");
    const verified = await consumePhoneVerification({
      verificationId: phoneVerificationId,
      phone: phoneRaw,
      purpose: "signup",
    });
    if (!verified) {
      return { fieldErrors: { phone: "휴대폰 인증을 완료해주세요." } };
    }
  }

  await logActivityEvent({
    anonymousId: await getAnonymousIdFromCookie(),
    eventType: "signup_started",
    entityType: "career_profile",
    metadata: {},
  });

  const privacyConsentAt = new Date().toISOString();
  const phone = normalizePhone(phoneRaw);

  // 가입 직후에는 취업 프로필 입력을 한 번 보여주고, 저장하거나 건너뛰면 원래 목적지로 보낸다.
  // 이메일 인증이 필요한 경우에도 인증 링크가 이 경로로 돌아오도록 emailRedirectTo에 함께 넣는다.
  // welcome=1: 가입 직후로 들어온 표시. 나중에 마이페이지에서 이어서 할 때는 붙지 않는다.
  const afterSignUp = `/onboarding/profile?welcome=1&next=${encodeURIComponent(next)}`;

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    // Mock Mode: Supabase 미설정 시 실제 계정 없이 회원을 하나 만들고 가짜 세션으로 로그인시킨다.
    // 가입 이후 화면(온보딩·마이페이지)을 확인하기 위한 용도이며, 서버를 다시 띄우면 사라진다.
    const { findMockMemberByLoginEmail, registerMockMember } = await import("@/mocks/users.mock");
    if (findMockMemberByLoginEmail(email)) {
      return { fieldErrors: { email: "이미 가입된 이메일입니다." } };
    }
    const member = registerMockMember({
      name,
      email,
      phone,
      marketingConsent,
      joinedAt: privacyConsentAt.slice(0, 10),
    });
    const { createMockSession } = await import("@/lib/auth/mock-session");
    await createMockSession(email);
    await saveSignupAgreements(member.id, privacyConsentAt);
    if (aiConsent) await saveSignupAiConsent(member.id);
    await logActivityEvent({
      userId: member.id,
      eventType: "signup_completed",
      entityType: "career_profile",
      metadata: { hasPhone: Boolean(phone), marketingConsent, aiConsent, termsVersion: TERMS_VERSION, mock: true },
    });
    // 가입 화면도 기록에 남기지 않는다. 가입을 마친 사람이 뒤로 가서 가입 폼을 다시 보지 않게.
    redirect(afterSignUp, RedirectType.replace);
  }

  // 이메일 인증 없이 즉시 가입시킨다. 이메일 미입력 시 전화번호 기반 합성 이메일로 계정을 식별한다.
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return { error: "회원가입 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요." };
  }
  const accountEmail = email || syntheticEmailFromPhone(phone!);

  const { data: created, error } = await admin.auth.admin.createUser({
    email: accountEmail,
    password,
    email_confirm: true,
    user_metadata: {
      name,
      phone,
      marketing_consent: marketingConsent,
      privacy_consent_at: privacyConsentAt,
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || error.status === 422) {
      return email
        ? { fieldErrors: { email: "이미 가입된 이메일입니다." } }
        : { fieldErrors: { phone: "이미 가입된 휴대전화번호입니다." } };
    }
    return { error: "회원가입 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요." };
  }

  const user = created.user;
  if (!user) {
    return { error: "회원가입 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요." };
  }

  // 세션 쿠키 발급 (방금 만든 계정으로 즉시 로그인)
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: accountEmail, password });
  if (signInError) {
    return { error: "가입은 완료되었지만 자동 로그인에 실패했습니다. 로그인 화면에서 다시 시도해주세요." };
  }

  // 트리거(0033 migration)가 profiles 등을 생성하지만, 실패 대비 idempotent 검증을 수행한다.
  await ensureUserProfile({
    userId: user.id,
    email: email || undefined,
    name,
    phone,
    marketingConsent,
    privacyConsentAt,
  });

  // [필수] 이용약관 · 개인정보 수집·이용 — 화면에서 체크한 시각을 새 칸에(검증을 통과했으니 둘 다 체크됨).
  await saveSignupAgreements(user.id, privacyConsentAt);

  // [선택] AI 국외 이전 동의 — 프로필 행이 생긴 뒤(트리거 · 위 ensureUserProfile)에 기존 동의 저장과 같은 길로 적는다.
  // 동의 창 · 설정과 같은 profiles.ai_consent_at · 같은 활동 기록(ai_consent_changed)이 남는다.
  if (aiConsent) await saveSignupAiConsent(user.id);

  // 가입 때 휴대폰 문자 인증을 통과했으면 그 번호를 포인트 계정에도 등록한다(가입 축하 포인트 지급).
  if (smsEnabled && phone) {
    const { registerPointPhone } = await import("@/services/points.service");
    await registerPointPhone(user.id, phone, { note: true }).catch(() => undefined);
  }

  const cookieStore = await cookies();
  const { firstTouch, lastTouch } = readAcquisitionCookiesServer((n) => cookieStore.get(n)?.value);
  await applyAcquisitionTouch({ userId: user.id, firstTouch, lastTouch });

  await logActivityEvent({
    userId: user.id,
    eventType: "signup_completed",
    entityType: "career_profile",
    metadata: { hasPhone: Boolean(phone), marketingConsent, aiConsent, termsVersion: TERMS_VERSION },
  });

  await afterAuthSuccess(user.id);
  // 가입 화면도 기록에 남기지 않는다. 가입을 마친 사람이 뒤로 가서 가입 폼을 다시 보지 않게.
  redirect(afterSignUp, RedirectType.replace);
}

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const identifier = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  // 로그인 성공 후에는 늘 내 상태가 모인 곳(웹은 마이페이지, 앱은 홈)으로 보낸다. next 로 원래 있던 화면에 되돌려 보내면
  // 회원이 자기 상태(진행 절차·프로필)를 못 보고 넘어가서, 아직 안 한 다음 할 일을 놓친다.
  // 다만 앱은 확정안대로 로그인 시트를 연 화면(next)에 그대로 남는다(afterLoginPath: 앱 + next 가 있을 때만, 우리 사이트 주소만).
  const after = afterLoginPath((await headers()).get("user-agent"), String(formData.get("next") ?? ""));

  if (!identifier || !password) {
    return { error: "이메일(또는 휴대전화번호)과 비밀번호를 입력해주세요." };
  }

  // 휴대전화번호로 로그인: 이메일 없이 가입한 회원은 합성 이메일로, 이메일 회원은 프로필에서 이메일을 찾는다.
  let email = identifier;
  const phoneDigits = extractPhoneDigits(identifier);
  if (phoneDigits) {
    email = syntheticEmailFromPhone(phoneDigits);
    const admin = createAdminSupabaseClient();
    if (admin) {
      const { data: profileRow } = await admin
        .from("profiles")
        .select("email")
        .in("phone", phoneMatchCandidates(phoneDigits))
        .not("email", "is", null)
        .limit(1)
        .maybeSingle();
      if (profileRow?.email) email = String(profileRow.email);
    }
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    // Mock Mode: Supabase 미설정 시 아무 이메일/비밀번호로나 가짜 세션을 만들어 로그인시킨다.
    const { createMockSession } = await import("@/lib/auth/mock-session");
    await createMockSession(email);
    redirect(after, RedirectType.replace);
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { error: "이메일 또는 비밀번호가 올바르지 않습니다." };
  }

  // 첫 사용자 테스트 계정(fresh…@baro.local): 로그인할 때마다 계정을 새로 만들어 가입 직후 화면으로 보낸다.
  if (isFreshTestEmail(email)) {
    const anonymousId = await getAnonymousIdFromCookie();
    const recreated = await recreateFreshTestAccount({ userId: data.user.id, email, password, anonymousId });
    if (recreated === "lost") {
      // 옛 계정은 지워졌는데 새로 못 만들었다 — 지운 계정으로 로그인시키지 않는다(다음 로그인이 "비밀번호 틀림"이 되므로 다시 만들어 달라고 안내)
      await supabase.auth.signOut();
      return { error: "테스트 계정을 다시 만들지 못했어요. 관리자에게 계정을 다시 만들어 달라고 해 주세요." };
    }
    if (recreated === "recreated") {
      const again = await supabase.auth.signInWithPassword({ email, password });
      if (again.error || !again.data.user) return { error: "테스트 계정을 다시 만들었어요. 한 번 더 로그인해 주세요." };
      await ensureUserProfile({ userId: again.data.user.id, email });
      // 이 기기의 비회원 기록은 잇지 않는다(방금 지웠다) — 푸시 토큰만 새 계정으로.
      // 기기 번호 쿠키는 지우지 않는다(브라우저 저장소에 같은 번호가 남아, 쿠키만 지우면 비회원 진단이 404가 된다)
      await relinkPushToken(again.data.user.id);
      // 새로 만든 계정은 약관 동의 전 — 새 소셜 회원과 똑같이 동의 화면부터 바로 띄우고, 동의 뒤 가입 직후 화면으로
      // (예전: 가입 직후 화면이 잠깐 그려졌다가 동의 화면으로 넘어갔다, 12-11). consent=1 = 동의 화면에서 알림톡 수신을 이미 물었다
      redirect(consentRedirectPath(`/onboarding/profile?welcome=1&consent=1&next=${encodeURIComponent(after)}`), RedirectType.replace);
    }
  }

  await ensureUserProfile({ userId: data.user.id, email });

  const { data: touched } = await supabase
    .from("profiles")
    .update({ last_active_at: new Date().toISOString() })
    .eq("id", data.user.id)
    .select("terms_agreed_at")
    .maybeSingle();

  await logActivityEvent({
    userId: data.user.id,
    eventType: "login_completed",
    entityType: "career_profile",
    metadata: {},
  });

  await afterAuthSuccess(data.user.id);

  // 필수 약관 동의 전이면 곧바로 동의 화면으로(마이페이지를 한 번 그렸다가 다시 넘어가는 깜빡임 · 옛 기기 하얀 화면 반복을 막는다, 12-11).
  // 칸을 못 읽으면(undefined) 예전처럼 보낸다.
  const termsAgreedAt = touched ? ((touched as { terms_agreed_at?: string | null }).terms_agreed_at ?? null) : undefined;
  // 로그인 화면을 기록에서 바꿔치기한다: 앱에서 밀어 뒤로 가면 로그인 화면으로 갔다가 곧바로 되돌려져 "제자리"처럼 보였다
  // 가려던 곳이 이미 동의 화면이면(동의 화면에서 로그인으로 왔을 때) 한 번 더 감싸지 않는다 — 감싸면 원래 가려던 곳을 잃는다
  const toConsent = needsTermsConsent(termsAgreedAt) && !after.startsWith("/consent");
  redirect(toConsent ? consentRedirectPath(after) : after, RedirectType.replace);
}

export async function signOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    const { clearMockSession } = await import("@/lib/auth/mock-session");
    await clearMockSession();
  }
  if (supabase) {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      await logActivityEvent({ userId: data.user.id, eventType: "logout", entityType: "career_profile", metadata: {} });
    }
    await supabase.auth.signOut();
    // 앱이면 이 기기를 회원에서 떼어, 로그아웃한 사람의 개인 알림이 더 오지 않게 한다.
    await relinkPushToken(null);
  }
  redirect("/");
}
