"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { getJobRepository } from "@/lib/repositories";
import { blockBusinessOfJob, unblockBusiness } from "@/services/employer/blocked-business.service";

/** 구직자의 "이 사장님 공고 안 보기" · 차단 풀기(설계 4-2). 화면 밖에서도 불릴 수 있어 매번 로그인 · 값을 확인한다. */

export interface BlockActionResult {
  ok: boolean;
  error?: string;
}

const SESSION_LOST = "로그인이 끊겼어요. 다시 로그인해 주세요.";
const TEMP_ERROR = "잠시 문제가 생겼어요. 다시 시도해 주세요.";

function refresh(jobId?: string) {
  revalidatePath("/mypage/blocked");
  if (jobId) revalidatePath(`/jobs/${jobId}`);
}

export async function blockEmployerOfJobAction(jobId: string): Promise<BlockActionResult> {
  if (typeof jobId !== "string" || !jobId) return { ok: false, error: "잘못된 요청이에요." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: SESSION_LOST };
  try {
    const r = await blockBusinessOfJob(user.id, jobId);
    if (!r.ok) return { ok: false, error: r.reason === "own_business" ? "내 공고는 차단할 수 없어요." : "차단할 수 없는 공고예요." };
  } catch (e) {
    console.error("[blocked-business] 차단 실패", e);
    return { ok: false, error: TEMP_ERROR };
  }
  refresh(jobId);
  return { ok: true };
}

/** 차단 풀기. 관리 화면은 businessId 로, 공고 상세는 jobId 로 부른다. */
export async function unblockEmployerAction(target: { businessId?: string; jobId?: string }): Promise<BlockActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: SESSION_LOST };
  try {
    let businessId = typeof target?.businessId === "string" ? target.businessId : "";
    const jobId = typeof target?.jobId === "string" ? target.jobId : "";
    if (!businessId && jobId) {
      const job = await getJobRepository()
        .findById(jobId)
        .catch(() => null);
      businessId = job?.employerBusinessId ?? "";
    }
    if (!businessId) return { ok: false, error: "잘못된 요청이에요." };
    await unblockBusiness(user.id, businessId);
  } catch (e) {
    console.error("[blocked-business] 차단 풀기 실패", e);
    return { ok: false, error: TEMP_ERROR };
  }
  refresh(target?.jobId);
  return { ok: true };
}
