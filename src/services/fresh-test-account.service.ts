import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isFreshTestEmail } from "@/lib/auth/fresh-test-account";

/*
  비회원 때 남긴 진단 기록은 회원을 지워도 회원 열만 비워진 채(SET NULL) anonymous_id 로 남는다.
  같은 기기로 다시 로그인하면 그 기록이 새 계정에 다시 붙어 "처음 쓰는 사람" 화면이 안 나온다 → 함께 지운다.
*/
const ANON_LINKED_TABLES = ["assessment_results", "assessment_sessions", "support_assessment_sessions"] as const;

/**
 * 첫 사용자 테스트 계정을 새로 만든다: 지금 계정과 그 기록을 모두 지우고, 같은 이메일 · 비밀번호로 새 계정을 만든다.
 * 비밀번호는 방금 로그인에 쓴 값을 그대로 쓴다(어디에도 따로 남기지 않는다).
 * 실패하면 false — 부르는 쪽은 그냥 원래 계정으로 로그인시킨다.
 */
export async function recreateFreshTestAccount(input: {
  userId: string;
  email: string;
  password: string;
  anonymousId?: string;
}): Promise<boolean> {
  if (!isFreshTestEmail(input.email)) return false;
  const admin = createAdminSupabaseClient();
  if (!admin) return false;

  for (const table of ANON_LINKED_TABLES) {
    const byUser = await admin.from(table).delete().eq("user_id", input.userId);
    if (byUser.error) console.error("[fresh-test] delete by user failed", table, byUser.error.code);
    if (input.anonymousId) {
      const byAnon = await admin.from(table).delete().eq("anonymous_id", input.anonymousId);
      if (byAnon.error) console.error("[fresh-test] delete by device failed", table, byAnon.error.code);
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(input.userId);
  if (deleteError) {
    console.error("[fresh-test] delete user failed", deleteError.message);
    return false;
  }
  const { error: createError } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
  });
  if (createError) {
    console.error("[fresh-test] create user failed", createError.message);
    return false;
  }
  return true;
}
