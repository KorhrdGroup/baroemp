import { createHash, randomInt } from "node:crypto";
import { getPhoneVerificationRepository } from "@/lib/repositories";
import type { PhoneSendBlockReason } from "@/lib/repositories/phone-verification-repository";
import { getSmsProvider } from "@/lib/sms";
import { notifyOps } from "@/services/ops-alert.service";
import { isValidKoreanPhone, normalizePhone } from "@/lib/utils/phone";
import { POINT_NAME } from "@/lib/points/labels";
import type { PhoneVerificationPurpose } from "@/types";

const CODE_TTL_MS = 3 * 60 * 1000;
const MAX_ATTEMPTS = 5;

/**
 * 목적별(가입 · 아이디 찾기 · 비밀번호 찾기 · 포인트) 하루 발송 한도. 대량 공격이 들어와도 문자 비용이 묶인다.
 * 평소(하루 최대 10건 안팎)의 100배. 바꾸려면 Vercel 환경변수 SMS_DAILY_CAP 을 고치고 재배포한다.
 * 한도를 아예 끌 수는 없다(0 · 음수 · 잘못된 값은 기본값 1000).
 */
export function dailySendCap(): number {
  const n = Number(process.env.SMS_DAILY_CAP);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1000;
}

const BLOCK_MESSAGES: Record<PhoneSendBlockReason, string> = {
  phone_hour: "인증번호 발송 횟수를 초과했습니다. 1시간 뒤에 다시 시도해주세요.",
  phone_day: "이 번호로 보낼 수 있는 인증번호를 모두 썼습니다. 24시간 뒤에 다시 시도해주세요.",
  ip_hour: "인증번호 요청이 너무 많습니다. 1시간 뒤에 다시 시도해주세요.",
  ip_day: "인증번호 요청이 너무 많습니다. 24시간 뒤에 다시 시도해주세요.",
  global: "지금은 인증번호를 보낼 수 없습니다. 잠시 후 다시 시도하시거나 고객센터로 연락해주세요.",
};

/** 운영자 알림 · 관리자 화면에서 쓰는 목적 이름. */
export const PURPOSE_LABELS: Record<PhoneVerificationPurpose, string> = {
  signup: "가입",
  find_id: "아이디 찾기",
  find_password: "비밀번호 찾기",
  points: POINT_NAME,
};

/** 코드 원문은 저장하지 않는다. 번호를 섞어 같은 코드라도 번호가 다르면 해시가 달라지게 한다. */
function hashCode(code: string, phone: string): string {
  return createHash("sha256").update(`${code}:${phone}`).digest("hex");
}

/**
 * 개발/테스트에서만 쓰는 최근 발급 코드 조회 (검증 스크립트용). 운영 코드 경로에서는 호출하지 않는다.
 * 운영(NODE_ENV === "production")에서는 항상 undefined를 반환한다.
 */
const lastIssuedCodes = new Map<string, string>();
export function __testOnlyPeekCode(phone: string, purpose: PhoneVerificationPurpose): string | undefined {
  if (process.env.NODE_ENV === "production") return undefined;
  return lastIssuedCodes.get(`${normalizePhone(phone)}:${purpose}`);
}

export async function sendPhoneVerificationCode(input: {
  phone: string;
  purpose: PhoneVerificationPurpose;
  /** 보낸 곳(IP) HMAC — 서버 액션에서 hashClientIp("sms") 로 구해 넘긴다. 없으면 IP 제한 없이 번호 · 전체 한도만. */
  ipHash?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const phone = normalizePhone(input.phone);
  if (!phone || !isValidKoreanPhone(phone)) {
    return { ok: false, error: "올바른 휴대전화번호를 입력해주세요." };
  }

  const provider = getSmsProvider();
  if (!provider) {
    return { ok: false, error: "휴대폰 인증 서비스가 준비 중입니다." };
  }

  const repo = getPhoneVerificationRepository();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // 번호 · 보낸 곳(IP) · 전체 하루 한도를 확인하면서 발급 기록을 만든다(0092). 걸리면 문자를 보내지 않는다.
  const created = await repo.createWithinLimits(
    {
      phone,
      purpose: input.purpose,
      codeHash: hashCode(code, phone),
      expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(),
      ipHash: input.ipHash ?? null,
    },
    dailySendCap(),
  );
  if (!created.ok) {
    if (created.reason === "global") {
      // 평소의 100배라 공격일 가능성이 크다. 운영자에게 문자로 알린다(같은 목적은 6시간에 한 번).
      await notifyOps(
        `sms_cap:${input.purpose}`,
        `[바로취업 운영] ${PURPOSE_LABELS[input.purpose]} 인증문자가 하루 한도(${dailySendCap()}건)에 걸려 멈췄습니다. 관리자 대시보드를 확인해 주세요.`,
      );
    }
    return { ok: false, error: BLOCK_MESSAGES[created.reason] };
  }
  if (process.env.NODE_ENV !== "production") {
    lastIssuedCodes.set(`${phone}:${input.purpose}`, code);
  }

  try {
    await provider.sendVerificationCode(phone, code);
  } catch (error) {
    console.error("[phone-verification] SMS 발송 실패", error);
    await repo.expire(created.id);
    return { ok: false, error: "인증번호 발송에 실패했습니다. 잠시 후 다시 시도해주세요." };
  }

  return { ok: true };
}

export async function verifyPhoneCode(input: {
  phone: string;
  code: string;
  purpose: PhoneVerificationPurpose;
}): Promise<{ ok: true; verificationId: string } | { ok: false; error: string }> {
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "올바른 휴대전화번호를 입력해주세요." };

  const repo = getPhoneVerificationRepository();
  const record = await repo.findLatestActive(phone, input.purpose);
  if (!record) {
    return { ok: false, error: "인증번호가 만료되었습니다. 다시 요청해주세요." };
  }

  const attempts = await repo.incrementAttempt(record.id);
  if (attempts > MAX_ATTEMPTS) {
    await repo.expire(record.id);
    return { ok: false, error: "인증 시도 횟수를 초과했습니다. 다시 요청해주세요." };
  }

  if (record.codeHash !== hashCode(input.code, phone)) {
    return { ok: false, error: "인증번호가 올바르지 않습니다." };
  }

  await repo.markVerified(record.id);
  return { ok: true, verificationId: record.id };
}

/**
 * 아이디찾기·비밀번호변경이 "휴대폰 인증을 실제로 통과했는지"를 서버에서 확인하고 1회용으로 소비한다.
 * verified/미소비/미만료/purpose·phone 일치를 모두 만족해야 true.
 */
export async function consumePhoneVerification(input: {
  verificationId: string;
  phone: string;
  purpose: PhoneVerificationPurpose;
}): Promise<boolean> {
  const phone = normalizePhone(input.phone);
  if (!phone) return false;

  const repo = getPhoneVerificationRepository();
  const record = await repo.findById(input.verificationId);
  if (!record) return false;
  if (record.phone !== phone) return false;
  if (record.purpose !== input.purpose) return false;
  if (!record.verifiedAt) return false;
  if (record.consumedAt) return false;
  if (new Date(record.expiresAt).getTime() < Date.now()) return false;

  await repo.markConsumed(record.id);
  return true;
}
