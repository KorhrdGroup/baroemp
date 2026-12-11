import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getDataSourceMode } from "@/lib/data/mode";
import {
  AI_REPORT_DETAIL_MAX,
  AI_REPORT_EXCERPT_MAX,
  AI_REPORT_FEATURES,
  AI_REPORT_REASONS,
  type AiReportFeature,
  type AiReportReason,
} from "@/lib/ai/report";
import { notifyOpsAfterResponse } from "@/services/ops-alert.service";

/**
 * AI 결과 신고를 저장하고 운영자에게 바로 알린다(구글 플레이 AI 생성 콘텐츠 정책: 신고를 보고 거르기에 쓴다).
 * Mock Mode(DB 없음)에서는 서버 기록만 남기고 접수된 것으로 본다(로컬 미리보기에서 화면 흐름을 볼 수 있게).
 */
export async function reportAiOutput(input: {
  userId: string;
  feature: AiReportFeature;
  reason: AiReportReason;
  detail: string;
  excerpt: string;
}): Promise<void> {
  const row = {
    reporter_user_id: input.userId,
    feature: input.feature,
    reason: input.reason,
    detail: input.detail.trim().slice(0, AI_REPORT_DETAIL_MAX) || null,
    output_excerpt: input.excerpt.trim().slice(0, AI_REPORT_EXCERPT_MAX) || null,
  };
  if (getDataSourceMode() === "mock") {
    console.info("[ai-report] (mock) 신고 접수", { feature: row.feature, reason: row.reason });
    return;
  }
  const db = createAdminSupabaseClient();
  if (!db) throw new Error("DB 연결이 없습니다.");
  const { error } = await db.from("ai_output_reports").insert(row);
  if (error) throw error;
  // 운영자 알림은 응답 뒤에 따로(실패해도 신고는 접수됨). 같은 기능은 1시간에 한 번만.
  notifyOpsAfterResponse(
    `ai-report:${input.feature}`,
    `[바로취업] AI 결과 신고 접수 · ${AI_REPORT_FEATURES[input.feature]} · ${AI_REPORT_REASONS[input.reason]}`,
    1,
  );
}
