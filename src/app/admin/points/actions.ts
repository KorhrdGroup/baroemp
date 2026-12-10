"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isPushConfigured, sendPushToUsers } from "@/lib/push/fcm";
import { POINT_NAME, POINT_NAME_OBJ, formatPoints } from "@/lib/points/labels";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { adjustPoints } from "@/services/admin-points.service";
import { cancelAtOffice, decidePointUse, forwardToOffice } from "@/services/point-use.service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 관리자 > 포인트 관리 > 직접 지급 · 차감(이사님 요청 20번).
 * - Server Action 은 화면 밖에서도 부를 수 있으므로 함수 안에서 관리자인지 다시 확인한다.
 * - 운영 빌드는 던진 오류 문구를 지우므로, 실패는 던지지 않고 { ok:false, error } 로 돌려준다.
 * - requestId: 화면이 폼을 열 때마다 새로 만든 번호. 두 번 눌리거나 다시 보내져도 DB 가 한 번만 처리한다.
 * - 누가(로그인한 관리자) · 언제 · 왜(사유)를 장부에 함께 남긴다.
 * - 지급이면 그 회원 앱으로 푸시 알림을 보낸다(12/10 사용자). 사유는 회원에게 보이지 않는 값이라 알림에 넣지 않는다.
 *   같은 요청이 다시 와 DB 가 건너뛴 경우(duplicate) · 차감 · 교육포인트를 꺼 둔 경우(POINTS_HIDDEN=1)는 보내지 않는다.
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
    if (kind === "grant" && !result.duplicate && process.env.POINTS_HIDDEN !== "1" && isPushConfigured()) {
      // 응답을 기다리게 하지 않는다. 앱을 안 깔았거나 알림을 안 켠 회원은 받을 기기가 없어 그냥 끝난다
      after(() =>
        sendPushToUsers([userId], {
          title: `${POINT_NAME} ${formatPoints(amount)}가 들어왔어요`,
          body: `한평생 바로취업에서 ${POINT_NAME_OBJ} 보내 드렸어요. 눌러서 확인해 보세요.`,
          url: "/mypage/points",
        })
          .then((r) => {
            // 앱을 지운 기기(removed)는 정상 정리라 빼고, 진짜 실패만 남긴다
            if (r.failed > r.removed) console.error("[admin-points] 지급 알림 일부 실패", { sent: r.sent, failed: r.failed });
          })
          .catch((e) => console.error("[admin-points] 지급 알림 실패", e)),
      );
    }
    revalidatePath("/admin/points");
    // 연결된 상담 줄 상태도 바뀐다(decidePointUse → 상담 완료 · 취소)
    revalidatePath("/admin/consultations");
    revalidatePath("/mypage/points");
    revalidatePath("/mypage");
  }
  return result;
}

/**
 * 관리자 > 포인트 관리 > 사용 신청: 상담 뒤 "사용 처리" 또는 "취소(잠근 포인트 되돌림)"(12/9, DB 0115 admin_decide_point_use).
 * - 함수 안에서 관리자인지 다시 확인하고, DB 도 처리자가 지금 관리자인지 한 번 더 본다.
 * - 처리 전(requested)일 때만 바뀐다. 두 번 눌러도 같은 처리면 "이미 처리됨"으로 끝난다.
 */
export async function decidePointUseAction(input: {
  requestId: string;
  decision: "used" | "cancelled";
}): Promise<{ ok: true; duplicate: boolean } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) return { ok: false, error: "관리자만 할 수 있습니다. 관리자 계정으로 다시 로그인해 주세요." };
  const { requestId, decision } = input ?? ({} as typeof input);
  if (typeof requestId !== "string" || !UUID.test(requestId)) return { ok: false, error: "신청을 다시 골라주세요." };
  if (decision !== "used" && decision !== "cancelled") return { ok: false, error: "사용 처리인지 취소인지 골라주세요." };

  const result = await decidePointUse({ requestId, adminId: user.id, decision });
  if (result.ok) {
    revalidatePath("/admin/points");
    revalidatePath("/mypage/points");
    revalidatePath("/mypage");
  }
  return result;
}

/**
 * 관리자 > 포인트 관리 > 사용 신청: 한평생 오피스로 다시 보내기(12/9).
 * 신청 직후 보내기가 실패했을 때(설정 없음 · 오피스 응답 없음 등). 오피스는 같은 신청 번호를 한 번만 넣으므로 여러 번 눌러도 안전하다.
 */
export async function resendPointUseToOfficeAction(input: {
  requestId: string;
  /** send: 처리 전 신청 보내기 · cancel: 취소한 신청의 취소 알림 */
  kind?: "send" | "cancel";
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) return { ok: false, error: "관리자만 할 수 있습니다. 관리자 계정으로 다시 로그인해 주세요." };
  const requestId = input?.requestId;
  if (typeof requestId !== "string" || !UUID.test(requestId)) return { ok: false, error: "신청을 다시 골라주세요." };
  const result = input.kind === "cancel" ? await cancelAtOffice(requestId) : await forwardToOffice(requestId);
  revalidatePath("/admin/points");
  return result.ok ? result : { ok: false, error: `오피스로 보내지 못했습니다(${result.error}).` };
}
