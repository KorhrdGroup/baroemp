"use server";
import { getCurrentUser } from "@/lib/auth/session";
import { isAiReportFeature, isAiReportReason } from "@/lib/ai/report";
import { reportAiOutput } from "@/services/ai-output-report.service";

export type AiReportResult = { ok: true } | { ok: false; error: string };

/** AI 결과 신고(화면의 "AI 결과 신고" 칸). 로그인한 회원만. */
export async function reportAiOutputAction(input: {
  feature: string;
  reason: string;
  detail: string;
  excerpt: string;
}): Promise<AiReportResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "로그인이 끊겼어요. 다시 로그인해 주세요." };
  if (!isAiReportFeature(input.feature)) return { ok: false, error: "신고할 수 없는 화면이에요." };
  if (!isAiReportReason(input.reason)) return { ok: false, error: "신고 사유를 골라 주세요." };
  try {
    await reportAiOutput({
      userId: user.id,
      feature: input.feature,
      reason: input.reason,
      detail: String(input.detail ?? ""),
      excerpt: String(input.excerpt ?? ""),
    });
    return { ok: true };
  } catch (e) {
    console.error("[ai-report] 신고 저장 실패", e);
    return { ok: false, error: "잠시 문제가 생겼어요. 다시 시도해 주세요." };
  }
}
