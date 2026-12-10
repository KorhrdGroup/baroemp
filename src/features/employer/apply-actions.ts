// src/features/employer/apply-actions.ts
"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getCurrentUser, requireSessionUser } from "@/lib/auth/session";
import { cancelDirectApplication, submitDirectApplication } from "@/services/employer/direct-application.service";
import { notifyEmployerOfApplicant } from "@/services/employer/employer-notify.service";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { grantApplyPoints } from "@/services/points.service";
import { pointsVisible } from "@/lib/app-shell/points-visible";

export interface ApplyState { error?: string }

const MESSAGES = {
  no_consent: "개인정보 제공에 동의해야 지원할 수 있어요.",
  closed: "마감됐거나 볼 수 없는 공고예요.",
  own_job: "내가 올린 공고에는 지원할 수 없어요.",
  blocked: "차단한 사장님의 공고예요. 차단을 풀고 지원해 주세요.",
  no_resume: "이력서를 다시 골라 주세요.",
  already: "이미 지원한 공고예요.",
} as const;

export async function submitApplyAction(_prev: ApplyState, fd: FormData): Promise<ApplyState> {
  const user = await requireSessionUser();
  const jobId = String(fd.get("jobId") ?? "");
  let r: Awaited<ReturnType<typeof submitDirectApplication>>;
  try {
    r = await submitDirectApplication(user.id, jobId, String(fd.get("resumeId") ?? ""), fd.get("consent") === "on");
  } catch (e) {
    console.error("[employer] 지원 실패", e);
    return { error: "잠시 문제가 생겼어요. 다시 시도해 주세요." };
  }
  if (!r.ok) return { error: MESSAGES[r.reason] };
  after(() => notifyEmployerOfApplicant(jobId));
  after(() =>
    logActivityEvent({ userId: user.id, eventType: "job_application_reported", entityType: "job", entityId: jobId, metadata: { channel: "direct" } }).catch(() => {}),
  );
  // 교육포인트: 외부 공고 "지원 기록"과 같은 규칙(마감 전 · 공고당 1번 · 하루 3 · 월 40건 + 첫 지원 보너스).
  // 공고당 1번이라 취소 뒤 다시 지원해도 또 쌓이지 않는다. 실패해도 지원은 끝났으므로 0 으로 넘어간다(grantApplyPoints 가 오류를 삼킨다).
  const granted = await grantApplyPoints(user.id, jobId);
  // 교육포인트를 숨긴 곳(웹 기본 · POINTS_HIDDEN)에서는 금액을 화면에 넘기지 않는다(적립은 그대로)
  const points = granted > 0 && (await pointsVisible()) ? granted : 0;
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/mypage");
  redirect(`/jobs/${jobId}?applied=1${points > 0 ? `&pts=${points}` : ""}`);
}

export async function cancelApplyAction(jobId: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "로그인이 끊겼어요. 다시 로그인해 주세요." };
  try {
    await cancelDirectApplication(user.id, jobId);
  } catch (e) {
    console.error("[employer] 지원 취소 실패", e);
    return { error: "잠시 문제가 생겼어요. 다시 시도해 주세요." };
  }
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/mypage");
  return {};
}
