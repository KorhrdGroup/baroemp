import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { isAdminRole } from "@/lib/auth/session";
import type { AppRole } from "@/types";

/*
  새 직업진단(내부 테스트) 숨은 링크. 관리자는 그냥 들어오고, 그 밖의 사람은
  /assessment/ai/enter?key=<AI_ASSESSMENT_PREVIEW_KEY> 로 한 번 들어오면 30일 동안 이 브라우저에서 쓸 수 있다.
  키를 바꾸면 예전 링크 · 쿠키는 모두 막힌다. 키가 없으면(설정 안 함) 관리자만.
*/

export const PREVIEW_COOKIE = "baro_assessment_preview";
export const PREVIEW_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function digest(value: string): string {
  return createHash("sha256").update(`baro-assessment-preview:${value}`).digest("hex");
}

export function previewKey(): string | undefined {
  return process.env.AI_ASSESSMENT_PREVIEW_KEY?.trim() || undefined;
}

export function isValidPreviewKey(key: string | null | undefined): boolean {
  const expected = previewKey();
  if (!expected || !key) return false;
  const a = Buffer.from(digest(key));
  const b = Buffer.from(digest(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 쿠키에 넣을 값(키 자체가 아니라 해시). */
export function previewCookieValue(): string | undefined {
  const key = previewKey();
  return key ? digest(key) : undefined;
}

export async function hasPreviewAccess(role: AppRole | undefined): Promise<boolean> {
  if (role && isAdminRole(role)) return true;
  const expected = previewCookieValue();
  if (!expected) return false;
  const got = (await cookies()).get(PREVIEW_COOKIE)?.value;
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
