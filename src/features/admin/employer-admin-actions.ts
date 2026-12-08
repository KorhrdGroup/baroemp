"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { setBusinessBlocked, setJobHidden } from "@/services/employer/employer-admin.service";

export interface AdminActionResult {
  ok: boolean;
  message?: string;
}

const NO_PERMISSION: AdminActionResult = { ok: false, message: "권한이 없어요." };

/** 관리자가 아니면 null. 서버 함수는 화면 밖에서 직접 불릴 수 있어 함수마다 확인한다. */
async function adminUserOrNull() {
  const user = await getCurrentUser();
  return user && isAdminRole(user.role) ? user : null;
}

export async function setJobHiddenAction(jobId: string, hidden: boolean): Promise<AdminActionResult> {
  const user = await adminUserOrNull();
  if (!user) return NO_PERMISSION;
  try {
    const result = await setJobHidden(jobId, hidden, user.id);
    revalidatePath("/admin/employer-jobs");
    return result;
  } catch (error) {
    console.error("[employer-admin] setJobHidden failed", error);
    return { ok: false, message: "처리하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}

export async function setBusinessBlockedAction(businessId: string, blocked: boolean): Promise<AdminActionResult> {
  const user = await adminUserOrNull();
  if (!user) return NO_PERMISSION;
  try {
    await setBusinessBlocked(businessId, blocked, blocked ? "관리자 차단" : undefined);
    revalidatePath("/admin/employer-jobs");
    return { ok: true };
  } catch (error) {
    console.error("[employer-admin] setBusinessBlocked failed", error);
    return { ok: false, message: "처리하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}
