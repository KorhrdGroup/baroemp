"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { recalculateLeadScore } from "@/services/lead-score.service";

/**
 * 관리자 화면의 Server Action 은 화면 JS 에 든 action ID 만 알면 어디서든 직접 부를 수 있다.
 * 페이지(레이아웃)의 관리자 검사로는 막히지 않으므로 함수마다 맨 처음에 다시 확인한다.
 */
async function assertAdmin(): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) throw new Error("관리자만 할 수 있습니다.");
}

export async function recalculateLeadScoreAction(userId: string) {
  await assertAdmin();
  const result = await recalculateLeadScore(userId);
  revalidatePath(`/admin/users/${userId}`);
  return {
    ok: true as const,
    score: result.breakdown.totalScore,
    grade: result.breakdown.grade,
  };
}
