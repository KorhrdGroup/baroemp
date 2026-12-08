"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { recalculateLeadScore } from "@/services/lead-score.service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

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

/**
 * 회원을 테스트 계정으로 표시/해제한다(이사님 요청 11번). 지우지 않고 표시만 하며,
 * 표시하면 통계 · 영업 리드 · 업셀링 숫자와 회원 목록 기본 보기에서 빠진다.
 * 직원 · 관리자는 원래 빠지므로 일반 회원(USER)만 바꾼다.
 */
export async function setTestAccountAction(userId: string, isTest: boolean) {
  await assertAdmin();
  // Server Action 은 아무 값으로나 직접 부를 수 있다 → 모양부터 확인한다.
  if (typeof isTest !== "boolean" || typeof userId !== "string" || !userId) {
    return { ok: false as const, error: "잘못된 요청입니다." };
  }
  const actor = await getCurrentUser();
  const client = createAdminSupabaseClient();
  // 운영 빌드는 Server Action 이 던진 오류 문구를 지운다 → 던지지 않고 돌려준다(권한 검사만 던진다).
  if (!client) return { ok: false as const, error: "DB 에 연결하지 못했습니다." };
  const { data, error } = await client
    .from("profiles")
    // 누가 · 언제 바꿨는지 함께 남긴다(실제 회원을 잘못 표시해 영업 리드에서 사라졌을 때 추적용).
    .update({ is_test: isTest, is_test_changed_at: new Date().toISOString(), is_test_changed_by: actor?.id ?? null })
    .eq("id", userId)
    .eq("role", "USER")
    .select("id");
  if (error) return { ok: false as const, error: `테스트 계정 표시를 바꾸지 못했습니다: ${error.message}` };
  if (!data || data.length === 0) return { ok: false as const, error: "일반 회원만 테스트 계정으로 표시할 수 있습니다." };
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  return { ok: true as const, isTest };
}
