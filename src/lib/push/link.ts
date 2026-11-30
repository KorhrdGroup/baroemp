import "server-only";
import { cookies } from "next/headers";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * 이 기기의 푸시 토큰을 지금 회원과 다시 잇는다(로그인 · 가입 · 로그아웃 때).
 *
 * 앱이 토큰을 등록할 때(/api/push/register) 그 토큰을 httpOnly 쿠키로도 남겨 둔다. 그래서 서버의 로그인 ·
 * 로그아웃 처리만으로 "이 기기 = 이 회원" 연결을 곧바로 바꿀 수 있다. 앱을 다시 켜기 전까지 이전 회원의
 * 개인 알림이 다음 사람 손의 휴대폰에 뜨는 일을 막는다. 웹 브라우저에는 이 쿠키가 없어 아무 일도 하지 않는다.
 */
export const PUSH_TOKEN_COOKIE = "baro_push_token";

export async function relinkPushToken(userId: string | null): Promise<void> {
  try {
    const token = (await cookies()).get(PUSH_TOKEN_COOKIE)?.value;
    if (!token) return;
    const admin = createAdminSupabaseClient();
    if (!admin) return;
    const { error } = await admin.from("push_tokens").update({ user_id: userId }).eq("token", token);
    if (error) console.error("[push] relink failed", { code: error.code });
  } catch {
    /* 푸시 연결 실패로 로그인 · 로그아웃을 막지 않는다 */
  }
}
