"use server";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { EMPLOYER_SETTABLE_STATUSES, openApplicant, setApplicationStatus, type EmployerSettableStatus } from "@/services/employer/direct-application.service";
import { toApplicantDetail, type BossApplicantDetail } from "@/lib/employer/app-view";

export async function setApplicantStatusAction(
  applicationId: string,
  jobId: string,
  status: EmployerSettableStatus,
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
  if (!changed) return { ok: false, error: "바꿀 수 없어요. 취소된 지원이거나, 합격 · 불합격을 이미 알린 지원이에요." };
  revalidatePath(`/employer/jobs/${jobId}/applicants`);
  return { ok: true };
}

/**
 * 앱 지원자 탭에서 지원자를 펼칠 때(확정안 ApplicantsTab): 열람으로 바꾸고(새 지원일 때만) 짧은 이력서 · 연락처를 돌려준다.
 * 목록에는 이름 · 나이 · 동네만 싣고, 연락처 · 이력서는 펼친 사람 것만 이렇게 받는다(열지 않은 지원자 개인정보를 화면에 미리 싣지 않게).
 */
export async function openApplicantAction(applicationId: string): Promise<{ ok: true; detail: BossApplicantDetail } | { ok: false; error: string }> {
  if (typeof applicationId !== "string" || !applicationId) return { ok: false, error: "잘못된 요청이에요." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "로그인이 끊겼어요. 다시 로그인해 주세요." };
  try {
    const app = await openApplicant(user.id, applicationId);
    if (!app) return { ok: false, error: "볼 수 없는 지원이에요. 취소됐거나 이용이 제한된 사업자예요." };
    return { ok: true, detail: toApplicantDetail(app, new Date()) };
  } catch (e) {
    console.error("[employer] 지원자 열기 실패", e);
    return { ok: false, error: "잠시 문제가 생겼어요. 다시 시도해 주세요." };
  }
}
