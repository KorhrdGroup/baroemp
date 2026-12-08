"use server";
import { getCurrentUser } from "@/lib/auth/session";
import { reportJob } from "@/services/employer/job-report.service";
import type { ReportReason } from "@/lib/employer/constants";

export interface ReportState {
  error?: string;
  done?: boolean;
  // React 19 는 액션이 끝나면 폼을 비우므로, 실패 때 고른 사유·적은 내용을 돌려줘 다시 채운다.
  values?: { reason: string; detail: string };
  nonce?: number;
}

export async function reportJobAction(_prev: ReportState, fd: FormData): Promise<ReportState> {
  const values = { reason: String(fd.get("reason") ?? ""), detail: String(fd.get("detail") ?? "") };
  const fail = (error: string): ReportState => ({ error, values, nonce: Date.now() });
  const user = await getCurrentUser();
  if (!user) return fail("로그인이 끊겼어요. 다시 로그인해 주세요.");
  let r: Awaited<ReturnType<typeof reportJob>>;
  try {
    r = await reportJob(user.id, String(fd.get("jobId") ?? ""), values.reason as ReportReason, values.detail);
  } catch (e) {
    console.error("[employer] 신고 저장 실패", e);
    return fail("잠시 문제가 생겼어요. 다시 시도해 주세요.");
  }
  if (r.ok) return { done: true };
  switch (r.reason) {
    case "already": return fail("이미 신고한 공고예요.");
    case "own_job": return fail("내 공고는 신고할 수 없어요.");
    case "invalid": return fail("신고 사유를 골라 주세요.");
    default: return fail("신고할 수 없는 공고예요.");
  }
}
