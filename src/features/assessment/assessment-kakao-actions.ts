"use server";

import { requireSessionUser } from "@/lib/auth/session";
import { sendAssessmentResultKakao, type AssessmentKakaoResult } from "@/services/assessment-kakao.service";

/** 직업진단 결과를 내 카카오톡으로 받기(알림톡 UP_0030) */
export async function sendAssessmentResultKakaoAction(sessionId: string, occupationId?: string): Promise<AssessmentKakaoResult> {
  const user = await requireSessionUser();
  if (typeof sessionId !== "string" || !sessionId || sessionId.length > 100) return { ok: false, reason: "not-found" };
  return sendAssessmentResultKakao({
    sessionId,
    userId: user.id,
    name: user.name,
    occupationId: typeof occupationId === "string" && occupationId.length <= 100 ? occupationId : undefined,
  });
}
