"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { adjustPoints } from "@/services/admin-points.service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 관리자 > 포인트 관리 > 직접 지급 · 차감(이사님 요청 20번).
 * - Server Action 은 화면 밖에서도 부를 수 있으므로 함수 안에서 관리자인지 다시 확인한다.
 * - 운영 빌드는 던진 오류 문구를 지우므로, 실패는 던지지 않고 { ok:false, error } 로 돌려준다.
 * - requestId: 화면이 폼을 열 때마다 새로 만든 번호. 두 번 눌리거나 다시 보내져도 DB 가 한 번만 처리한다.
 * - 누가(로그인한 관리자) · 언제 · 왜(사유)를 장부에 함께 남긴다.
 */
export async function adjustPointsAction(input: {
  userId: string;
  kind: "grant" | "deduct";
  amount: number;
  memo: string;
  requestId: string;
}): Promise<{ ok: true; balance: number; duplicate: boolean } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) return { ok: false, error: "관리자만 할 수 있습니다. 관리자 계정으로 다시 로그인해 주세요." };

  // 아무 값으로나 직접 부를 수 있다 → 모양부터 확인한다.
  const { userId, kind, amount, memo, requestId } = input ?? ({} as typeof input);
  if (typeof userId !== "string" || !UUID.test(userId)) return { ok: false, error: "회원을 다시 골라주세요." };
  if (kind !== "grant" && kind !== "deduct") return { ok: false, error: "지급인지 차감인지 골라주세요." };
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0 || amount > 10_000_000) {
    return { ok: false, error: "금액은 1 이상 1,000만 이하의 정수로 적어주세요." };
  }
  const reason = typeof memo === "string" ? memo.trim() : "";
  if (!reason) return { ok: false, error: "사유를 적어주세요." };
  if (reason.length > 200) return { ok: false, error: "사유는 200자 안으로 적어주세요." };
  if (typeof requestId !== "string" || !UUID.test(requestId)) {
    return { ok: false, error: "요청이 올바르지 않습니다. 화면을 새로고침한 뒤 다시 시도해주세요." };
  }

  const result = await adjustPoints({
    userId,
    amount: kind === "grant" ? amount : -amount,
    memo: reason,
    adminId: user.id,
    requestId,
  });
  if (result.ok) {
    revalidatePath("/admin/points");
    revalidatePath("/mypage/points");
    revalidatePath("/mypage");
  }
  return result;
}
