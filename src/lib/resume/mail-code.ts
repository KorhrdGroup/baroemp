import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

/*
  받을 메일 확인 번호(12-11). 서버에서만 쓴다(services/mail-address.service).
  번호는 6자리, 10분, 5번 틀리면 끝. DB 에는 번호 원문이 아니라 HMAC(회원 · 메일 · 번호)만 남긴다.
*/

export const MAIL_CODE_TTL_MS = 10 * 60 * 1000;
export const MAIL_CODE_MAX_ATTEMPTS = 5;

export function makeMailCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashMailCode(input: { code: string; userId: string; email: string }, secret: string): string {
  return createHmac("sha256", secret).update(`${input.userId}\n${input.email.toLowerCase()}\n${input.code}`).digest("hex");
}

/** 적은 번호가 맞는가(숫자 6자리만, 같은 시간 비교) */
export function mailCodeMatches(input: { code: string; userId: string; email: string }, savedHash: string, secret: string): boolean {
  const code = input.code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return false;
  const a = Buffer.from(hashMailCode({ ...input, code }, secret), "hex");
  const b = Buffer.from(savedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
