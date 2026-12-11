"use server";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { APPLICANT_REPORT_REASONS, type ApplicantReportReason } from "@/lib/employer/constants";
import { blockApplicant, reportApplicant, unblockApplicant } from "@/services/employer/blocked-applicant.service";

/** 사장님의 지원자 신고 · 차단 · 차단 풀기(12/11 스토어 검수). 서버 액션은 누구나 부를 수 있어 매번 로그인 · 값을 확인한다. */

export interface ApplicantSafetyResult {
  ok: boolean;
  error?: string;
}

const SESSION_LOST = "로그인이 끊겼어요. 다시 로그인해 주세요.";
const TEMP_ERROR = "잠시 문제가 생겼어요. 다시 시도해 주세요.";

function refresh() {
  revalidatePath("/employer", "layout");
}

/** 신고(그리고 함께 차단을 골랐으면 차단까지). */
export async function reportApplicantAction(input: {
  applicationId: string;
  reason: string;
  detail: string;
  alsoBlock: boolean;
}): Promise<ApplicantSafetyResult> {
  const applicationId = typeof input?.applicationId === "string" ? input.applicationId : "";
  if (!applicationId) return { ok: false, error: "잘못된 요청이에요." };
  if (!Object.prototype.hasOwnProperty.call(APPLICANT_REPORT_REASONS, input.reason)) return { ok: false, error: "신고 사유를 골라 주세요." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: SESSION_LOST };
  try {
    const r = await reportApplicant(user.id, applicationId, input.reason as ApplicantReportReason, String(input.detail ?? ""));
    // 이미 신고한 지원이어도 차단은 이어서 할 수 있게 한다
    if (!r.ok && r.reason !== "already") return { ok: false, error: r.reason === "invalid" ? "신고 사유를 골라 주세요." : "신고할 수 없는 지원이에요." };
    if (input.alsoBlock === true) {
      const b = await blockApplicant(user.id, applicationId);
      if (!b.ok)
        return {
          ok: false,
          error: b.reason === "no_business" ? "신고는 받았어요. 차단은 사업자 확인 뒤에 할 수 있어요." : "신고는 받았지만 차단하지 못했어요. 다시 시도해 주세요.",
        };
    }
  } catch (e) {
    console.error("[employer] 지원자 신고 실패", e);
    return { ok: false, error: TEMP_ERROR };
  }
  refresh();
  return { ok: true };
}

export async function blockApplicantAction(applicationId: string): Promise<ApplicantSafetyResult> {
  if (typeof applicationId !== "string" || !applicationId) return { ok: false, error: "잘못된 요청이에요." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: SESSION_LOST };
  try {
    const r = await blockApplicant(user.id, applicationId);
    if (!r.ok) return { ok: false, error: r.reason === "no_business" ? "사업자 확인 뒤에 차단할 수 있어요." : "차단할 수 없는 지원이에요." };
  } catch (e) {
    console.error("[employer] 지원자 차단 실패", e);
    return { ok: false, error: TEMP_ERROR };
  }
  refresh();
  return { ok: true };
}

export async function unblockApplicantAction(applicantUserId: string): Promise<ApplicantSafetyResult> {
  if (typeof applicantUserId !== "string" || !applicantUserId) return { ok: false, error: "잘못된 요청이에요." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: SESSION_LOST };
  try {
    await unblockApplicant(user.id, applicantUserId);
  } catch (e) {
    console.error("[employer] 지원자 차단 풀기 실패", e);
    return { ok: false, error: TEMP_ERROR };
  }
  refresh();
  return { ok: true };
}
