"use server";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { EMPLOYER_SETTABLE_STATUSES, setApplicationStatus } from "@/services/employer/direct-application.service";

export async function setApplicantStatusAction(
  applicationId: string,
  jobId: string,
  status: "contacted" | "hired" | "rejected",
): Promise<{ ok: boolean; error?: string }> {
  // 서버 액션은 누구나 호출할 수 있어 타입만 믿지 않고 값을 다시 확인한다.
  if (!(EMPLOYER_SETTABLE_STATUSES as readonly string[]).includes(status)) {
    return { ok: false, error: "잘못된 요청이에요." };
  }
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "로그인이 끊겼어요. 다시 로그인해 주세요." };
  let changed: boolean;
  try {
    changed = await setApplicationStatus(user.id, applicationId, status);
  } catch (e) {
    console.error("[employer] 지원 상태 변경 실패", e);
    return { ok: false, error: "잠시 문제가 생겼어요. 다시 시도해 주세요." };
  }
  if (!changed) return { ok: false, error: "이미 취소된 지원이거나 바꿀 수 없어요." };
  revalidatePath(`/employer/jobs/${jobId}/applicants`);
  return { ok: true };
}
