import "server-only";
import { createHmac } from "node:crypto";
import { getSupabaseServiceRoleKey } from "@/lib/supabase/env";

/**
 * 인쇄 주소 토큰(print-token.ts)의 서명 키.
 *
 * 새 환경변수를 만들지 않고, 서버에만 있는 비밀값 SUPABASE_SERVICE_ROLE_KEY 에서 HMAC-SHA256 으로 파생한다:
 *   키 = HMAC-SHA256(SUPABASE_SERVICE_ROLE_KEY, "baro-print-link/v1")
 * - 용도 문자열이 들어가 이 키는 인쇄 주소에만 쓰이고, 원래 비밀값을 그대로 쓰지도 · 드러내지도 않는다.
 * - 서비스 키를 바꾸면 이미 나간 인쇄 주소(최대 10분)만 무효가 된다. 다른 데는 영향이 없다.
 * - 용도 문자열의 v1 을 바꾸면 모든 인쇄 주소를 한 번에 무효로 할 수 있다.
 * 값이 없으면(키 없는 로컬 · Mock) null — 인쇄 주소를 만들지도 받지도 않는다.
 */
export function getPrintLinkKey(): Buffer | null {
  const secret = getSupabaseServiceRoleKey();
  if (!secret) return null;
  return createHmac("sha256", secret).update("baro-print-link/v1").digest();
}

