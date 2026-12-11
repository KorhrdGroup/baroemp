import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isFreshTestEmail } from "@/lib/auth/fresh-test-account";
import { prepareMemberAssessmentCleanup } from "@/services/member-assessment-cleanup.service";

/** 결과: 새로 만듦 · 지우기 전에 실패(원래 계정 그대로) · 지운 뒤 만들기 실패(계정이 없어짐 — 로그인시키면 안 된다) */
export type FreshRecreateResult = "recreated" | "unchanged" | "lost";

/**
 * 첫 사용자 테스트 계정을 새로 만든다: 지금 계정과 그 기록을 모두 지우고, 같은 이메일 · 비밀번호로 새 계정을 만든다.
 * 비밀번호는 방금 로그인에 쓴 값을 그대로 쓴다(어디에도 따로 남기지 않는다).
 */
export async function recreateFreshTestAccount(input: {
  userId: string;
  email: string;
  password: string;
  anonymousId?: string;
}): Promise<FreshRecreateResult> {
  if (!isFreshTestEmail(input.email)) return "unchanged";
  const admin = createAdminSupabaseClient();
  if (!admin) return "unchanged";

  // 진단 기록은 회원을 지워도 남아 같은 기기에서 다시 붙으므로 함께 지운다(탈퇴와 같은 정리)
  const cleanup = await prepareMemberAssessmentCleanup(admin, { userId: input.userId, anonymousId: input.anonymousId });

  const { error: deleteError } = await admin.auth.admin.deleteUser(input.userId);
  if (deleteError) {
    console.error("[fresh-test] delete user failed", deleteError.message);
    return "unchanged";
  }
  await cleanup.run();
  const { error: createError } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
  });
  if (createError) {
    console.error("[fresh-test] create user failed", createError.message);
    return "lost";
  }
  return "recreated";
}
