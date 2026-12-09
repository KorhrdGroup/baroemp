"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { updateConsultationRequestStatus } from "@/services/consultation-requests.service";
import { isConsultationStatus } from "@/lib/consultation/constants";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 상담 신청 처리 상태 바꾸기. 화면 밖에서 직접 불러도 막히도록 함수 안에서 관리자인지 다시 확인한다.
 * 포인트 사용 신청 줄은 서비스가 거절한다(reason "point_use") — 포인트 관리에서 처리해야 잠긴 포인트가 풀린다.
 */
export async function updateConsultationStatusAction(
  id: string,
  status: string,
): Promise<{ ok: boolean; reason?: "not_found" | "point_use" | "error" | "invalid" }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) throw new Error("관리자만 할 수 있습니다.");
  if (!UUID.test(id) || !isConsultationStatus(status)) return { ok: false, reason: "invalid" };

  const res = await updateConsultationRequestStatus(id, status, user.id);
  if (res.ok) {
    revalidatePath("/admin/consultations");
    return { ok: true };
  }
  return { ok: false, reason: res.reason };
}
