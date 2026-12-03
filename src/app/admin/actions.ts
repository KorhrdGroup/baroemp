"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { recalculateLeadScore } from "@/services/lead-score.service";
import { syncJobsFromProvider } from "@/services/job-sync.service";
import { syncSupportProgramsFromProvider } from "@/services/support-sync.service";
import { getAssessmentRepository, getJobRepository, getSupportProgramRepository } from "@/lib/repositories";
import type { JobSyncSummary, SupportSyncSummary } from "@/types";

/**
 * 관리자 화면의 Server Action 은 화면 JS 에 든 action ID 만 알면 어디서든 직접 부를 수 있다.
 * 페이지(레이아웃)의 관리자 검사로는 막히지 않으므로 함수마다 맨 처음에 다시 확인한다.
 */
async function assertAdmin(): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) throw new Error("관리자만 할 수 있습니다.");
}

export async function recalculateLeadScoreAction(userId: string) {
  await assertAdmin();
  const result = await recalculateLeadScore(userId);
  revalidatePath(`/admin/users/${userId}`);
  return {
    ok: true as const,
    score: result.breakdown.totalScore,
    grade: result.breakdown.grade,
  };
}

export async function toggleAssessmentActiveAction(assessmentId: string) {
  await assertAdmin();
  const repo = getAssessmentRepository();
  const assessment = await repo.findById(assessmentId);
  if (!assessment) return { ok: false as const, message: "검사를 찾을 수 없습니다." };
  await repo.update(assessmentId, { isActive: !assessment.isActive });
  revalidatePath("/admin/assessments");
  revalidatePath(`/admin/assessments/${assessmentId}`);
  return { ok: true as const, isActive: !assessment.isActive };
}

export async function syncJobsAction(): Promise<JobSyncSummary> {
  await assertAdmin();
  const summary = await syncJobsFromProvider({ triggeredBy: "admin" });
  revalidatePath("/admin/jobs");
  return summary;
}

export async function toggleJobActiveAction(jobId: string): Promise<{ ok: boolean; isActive?: boolean }> {
  await assertAdmin();
  const repo = getJobRepository();
  const job = await repo.findById(jobId);
  if (!job) return { ok: false };
  const updated = await repo.update(jobId, {
    isActive: !job.isActive,
    closedAt: !job.isActive ? undefined : new Date().toISOString(),
  });
  revalidatePath("/admin/jobs");
  return { ok: true, isActive: updated?.isActive };
}

export async function syncSupportProgramsAction(): Promise<SupportSyncSummary> {
  await assertAdmin();
  const summary = await syncSupportProgramsFromProvider({ triggeredBy: "admin" });
  revalidatePath("/admin/support");
  return summary;
}

export async function toggleSupportProgramActiveAction(
  supportProgramId: string,
): Promise<{ ok: boolean; isActive?: boolean }> {
  await assertAdmin();
  const repo = getSupportProgramRepository();
  const program = await repo.findById(supportProgramId);
  if (!program) return { ok: false };
  const updated = await repo.update(supportProgramId, {
    isActive: !program.isActive,
    closedAt: !program.isActive ? undefined : new Date().toISOString(),
  });
  revalidatePath("/admin/support");
  return { ok: true, isActive: updated?.isActive };
}

/** V1: drag & drop 대신 순서 숫자를 직접 입력해 문항 순서를 변경한다. */
export async function updateQuestionOrderAction(assessmentId: string, questionId: string, newOrder: number) {
  await assertAdmin();
  const repo = getAssessmentRepository();
  const assessment = await repo.findById(assessmentId);
  if (!assessment) return { ok: false as const, message: "검사를 찾을 수 없습니다." };

  const questions = assessment.questions.map((q) =>
    q.id === questionId ? { ...q, orderIndex: newOrder } : q,
  );
  await repo.update(assessmentId, { questions });
  revalidatePath(`/admin/assessments/${assessmentId}`);
  return { ok: true as const };
}
