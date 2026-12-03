import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { getSupabaseServiceRoleKey } from "@/lib/supabase/env";

/**
 * 요청을 보낸 곳(IP)을 원문 대신 HMAC 값으로 돌려준다. 같은 곳에서 몰아 보내는지 세는 데만 쓴다.
 * - 운영(Vercel)은 x-forwarded-for 를 Vercel 이 직접 채우므로 첫 값을 믿어도 된다.
 * - scope 를 섞어 기능마다 다른 값이 나오게 한다(한 표의 값으로 다른 표를 맞춰 보지 못하게).
 * - IP 를 알 수 없으면(로컬 등) null — 이때는 IP 제한 없이 번호 · 회원 제한만 걸린다.
 */
export async function hashClientIp(scope: string): Promise<string | null> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim();
  const key = getSupabaseServiceRoleKey();
  if (!ip || !key) return null;
  return createHmac("sha256", key).update(`${scope}:${ip}`).digest("hex").slice(0, 32);
}
