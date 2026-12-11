"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { markReportHandled, REPORT_KINDS, type ReportKind } from "@/services/admin-reports.service";

/** 관리자 > 신고 확인의 "처리했어요". 서버 함수는 화면 밖에서 직접 불릴 수 있어 관리자인지 매번 본다. */
export async function markReportHandledAction(kind: string, id: string): Promise<{ ok: boolean; message?: string }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) return { ok: false, message: "권한이 없어요." };
  if (!REPORT_KINDS.includes(kind as ReportKind) || typeof id !== "string" || !id) return { ok: false, message: "잘못된 요청이에요." };
  try {
    const result = await markReportHandled(kind as ReportKind, id, user.id);
    revalidatePath("/admin/reports");
    if (result === "missing") return { ok: false, message: "신고를 찾지 못했어요. 새로고침해 주세요." };
    return result === "already" ? { ok: true, message: "이미 처리된 신고예요." } : { ok: true };
  } catch (error) {
    console.error("[admin-reports] markReportHandled failed", error);
    return { ok: false, message: "처리하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}
