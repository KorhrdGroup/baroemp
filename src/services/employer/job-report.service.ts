// src/services/employer/job-report.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { EMPLOYER_SOURCE, REPORT_REASONS, type ReportReason } from "@/lib/employer/constants";
import { shouldAutoHide } from "@/lib/employer/rules";

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

export type ReportJobResult =
  | { ok: true; hidden: boolean }
  | { ok: false; reason: "not_found" | "already" | "own_job" | "invalid" };

export async function reportJob(
  userId: string,
  jobId: string,
  reason: ReportReason,
  detail: string,
): Promise<ReportJobResult> {
  if (!Object.prototype.hasOwnProperty.call(REPORT_REASONS, reason)) return { ok: false, reason: "invalid" };
  const db = admin();
  const { data: job, error: jobError } = await db.from("jobs").select("id, owner_user_id, external_source, hidden_reason").eq("id", jobId).maybeSingle();
  // 잘못된 id 형식(22P02)은 없는 공고로, 그 밖의 DB 오류는 그대로 올린다.
  if (jobError && jobError.code !== "22P02") throw jobError;
  const j = job as { id: string; owner_user_id: string | null; external_source: string | null; hidden_reason: string | null } | null;
  if (!j || j.external_source !== EMPLOYER_SOURCE || j.hidden_reason) return { ok: false, reason: "not_found" };
  if (j.owner_user_id === userId) return { ok: false, reason: "own_job" };
  const { error } = await db.from("job_reports").insert({ job_id: jobId, reporter_user_id: userId, reason, detail: detail.slice(0, 500) || null });
  if (error?.code === "23505") return { ok: false, reason: "already" };
  if (error) throw error;
  const { count, error: countError } = await db
    .from("job_reports")
    .select("id", { count: "exact", head: true })
    .eq("job_id", jobId)
    .is("handled_at", null);
  if (countError) throw countError;
  let hidden = false;
  if (shouldAutoHide(count ?? 0)) {
    // 다른 숨김 사유가 이미 있으면 덮어쓰지 않는다.
    const { data: updated, error: updateError } = await db
      .from("jobs")
      .update({ hidden_reason: "reports", is_active: false })
      .eq("id", jobId)
      .is("hidden_reason", null)
      .select("id");
    if (updateError) throw updateError;
    hidden = (updated?.length ?? 0) > 0;
  }
  return { ok: true, hidden };
}
