"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, requireSessionUser } from "@/lib/auth/session";
import {
  consumePhoneVerification,
  sendPhoneVerificationCode,
  verifyPhoneCode,
} from "@/services/phone-verification.service";
import {
  checkInToday,
  checkPointSmsAllowed,
  isPointPhoneVerified,
  recordPointSmsSend,
  registerPointPhone,
} from "@/services/points.service";
import { isValidKoreanPhone, normalizePhone } from "@/lib/utils/phone";
import { hashClientIp } from "@/lib/security/client-ip";

/** 포인트용 휴대폰 인증번호 보내기(로그인한 회원만, 회원별 하루 5회). */
export async function sendPointPhoneCodeAction(input: { phone: string }): Promise<{ ok: boolean; error?: string }> {
  const user = await requireSessionUser();
  const phone = normalizePhone(input.phone);
  if (!phone || !isValidKoreanPhone(phone)) return { ok: false, error: "올바른 휴대전화번호를 입력해주세요." };
  // 문자를 보내기 전에 막을 수 있는 건 먼저 막는다(문자비 · 남의 번호로 문자 폭탄 방지).
  const blocked = await checkPointSmsAllowed(user.id, phone);
  if (blocked) return { ok: false, error: blocked };
  const result = await sendPhoneVerificationCode({ phone, purpose: "points", ipHash: await hashClientIp("sms") });
  if (!result.ok) return { ok: false, error: result.error };
  await recordPointSmsSend(user.id, phone).catch(() => undefined);
  return { ok: true };
}

/** 인증번호 확인 → 1회용으로 소비 → 포인트 계정에 번호 등록 → 가입 축하 + 이미 한 활동 + 오늘 출석 적립. */
export async function verifyPointPhoneAction(input: {
  phone: string;
  code: string;
}): Promise<{ ok: boolean; granted?: number; error?: string }> {
  const user = await requireSessionUser();
  const code = String(input.code ?? "").replace(/\D/g, "");
  if (code.length !== 6) return { ok: false, error: "인증번호 6자리를 입력해주세요." };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "올바른 휴대전화번호를 입력해주세요." };

  const verified = await verifyPhoneCode({ phone, code, purpose: "points" });
  if (!verified.ok) return { ok: false, error: verified.error };
  // 같은 인증번호를 다른 계정에서 다시 쓰지 못하게 바로 소비한다.
  const consumed = await consumePhoneVerification({ verificationId: verified.verificationId, phone, purpose: "points" });
  if (!consumed) return { ok: false, error: "인증번호가 만료되었습니다. 다시 요청해주세요." };

  const result = await registerPointPhone(user.id, phone);
  if (!result.ok) return { ok: false, error: result.error };
  // 인증한 날 출석도 바로 넣는다(화면 출석은 인증 전에 이미 지나갔을 수 있다).
  const attendance = await checkInToday(user.id);
  revalidatePath("/mypage");
  revalidatePath("/mypage/points");
  return { ok: true, granted: result.granted + attendance };
}

/** 오늘 출석. 화면(웹 · 앱)이 하루 한 번 부른다. 비로그인 · 미인증 · 이미 출석이면 0. */
export async function checkInAction(): Promise<{ granted: number; verified: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { granted: 0, verified: false };
  const granted = await checkInToday(user.id);
  if (granted > 0) return { granted, verified: true };
  return { granted: 0, verified: await isPointPhoneVerified(user.id).catch(() => false) };
}
