// src/services/employer/blocked-applicant.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { APPLICANT_REPORT_REASONS, type ApplicantReportReason } from "@/lib/employer/constants";
import { notifyOpsAfterResponse } from "@/services/ops-alert.service";
import { getBusinessByUser } from "./employer-business.service";
import { ownedApplication } from "./direct-application.service";

/**
 * 사장님이 지원자를 신고 · 차단(DB 0126, 12/11 스토어 검수 — 애플 1.2 · 구글 플레이 UGC).
 * 구직자 → 사장님 쪽(job-report.service · blocked-business.service)과 짝이다. 표는 서버(서비스 키)로만 읽고 쓴다.
 */

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

/** 이 사업자가 이 회원을 차단했는지(지원 받기 전에 본다). */
export async function isApplicantBlockedByBusiness(businessId: string, applicantUserId: string): Promise<boolean> {
  const { data, error } = await admin()
    .from("employer_blocked_applicants")
    .select("applicant_user_id")
    .eq("business_id", businessId)
    .eq("applicant_user_id", applicantUserId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw error;
  return Boolean(data);
}

export type ApplicantReportResult = { ok: true } | { ok: false; reason: "not_found" | "already" | "invalid" };

/** 지원자 신고. 같은 지원은 한 번만. 운영자에게 바로 알린다(24시간 안 확인 — 사장님 이용 규칙). */
export async function reportApplicant(
  ownerId: string,
  applicationId: string,
  reason: ApplicantReportReason,
  detail: string,
): Promise<ApplicantReportResult> {
  if (!Object.prototype.hasOwnProperty.call(APPLICANT_REPORT_REASONS, reason)) return { ok: false, reason: "invalid" };
  const app = await ownedApplication(ownerId, applicationId);
  if (!app) return { ok: false, reason: "not_found" };
  const business = await getBusinessByUser(ownerId);
  const { error } = await admin()
    .from("applicant_reports")
    .insert({
      application_id: app.id,
      business_id: business?.id ?? null,
      reporter_user_id: ownerId,
      applicant_user_id: app.applicantUserId,
      reason,
      detail: detail.trim().slice(0, 500) || null,
    });
  if (error?.code === "23505") return { ok: false, reason: "already" };
  if (error) throw error;
  notifyOpsAfterResponse(
    `applicant-report:${app.applicantUserId}`,
    `[바로취업] 사장님이 지원자를 신고했어요(${APPLICANT_REPORT_REASONS[reason]}) — 관리자 › 신고 확인에서 24시간 안에 확인해 주세요.`,
    1,
  );
  return { ok: true };
}

export type ApplicantBlockResult = { ok: true } | { ok: false; reason: "not_found" | "no_business" };

/**
 * 지원자 차단. 차단 줄을 남기고, 그 사람이 이 사장님 공고에 넣은 지원(취소 안 된 것)을 모두 취소 상태로 바꿔 이력서 사본을 지운다.
 * (취소 상태는 사장님 목록 · 숫자 · 알림 어디에도 잡히지 않는다. 지원자 쪽에는 지원 전 상태로 보이고, 다시 지원하면 막힌다.)
 */
export async function blockApplicant(ownerId: string, applicationId: string): Promise<ApplicantBlockResult> {
  const app = await ownedApplication(ownerId, applicationId);
  if (!app) return { ok: false, reason: "not_found" };
  const business = await getBusinessByUser(ownerId);
  if (!business) return { ok: false, reason: "no_business" };
  const db = admin();
  const { error } = await db
    .from("employer_blocked_applicants")
    .upsert(
      { business_id: business.id, applicant_user_id: app.applicantUserId, applicant_name: app.snapshot?.name?.trim() || null },
      { onConflict: "business_id,applicant_user_id", ignoreDuplicates: true },
    );
  if (error) throw error;
  const { data: jobs, error: jobsError } = await db.from("jobs").select("id").eq("owner_user_id", ownerId).limit(1000);
  if (jobsError) throw jobsError;
  const jobIds = ((jobs ?? []) as { id: string }[]).map((j) => j.id);
  if (jobIds.length > 0) {
    const now = new Date().toISOString();
    const { error: upError } = await db
      .from("direct_applications")
      .update({ status: "cancelled", resume_snapshot: null, snapshot_purged_at: now, status_changed_at: now })
      .eq("applicant_user_id", app.applicantUserId)
      .in("job_id", jobIds)
      .neq("status", "cancelled");
    if (upError) throw upError;
  }
  return { ok: true };
}

export interface BlockedApplicantItem {
  applicantUserId: string;
  name: string;
  blockedAt: string;
}

/** 더보기 › 차단한 지원자 목록. 최근 차단부터. 사업자 확인 전이면 빈 목록. */
export async function listBlockedApplicants(ownerId: string): Promise<BlockedApplicantItem[]> {
  const business = await getBusinessByUser(ownerId);
  if (!business) return [];
  const { data, error } = await admin()
    .from("employer_blocked_applicants")
    .select("applicant_user_id, applicant_name, created_at")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return ((data ?? []) as { applicant_user_id: string; applicant_name: string | null; created_at: string }[]).map((r) => ({
    applicantUserId: r.applicant_user_id,
    name: r.applicant_name?.trim() || "이름 없는 지원자",
    blockedAt: r.created_at,
  }));
}

/** 차단 풀기. 풀 게 없었으면 false. 취소된 지원은 되돌리지 않는다(지원자가 다시 지원하면 된다). */
export async function unblockApplicant(ownerId: string, applicantUserId: string): Promise<boolean> {
  const business = await getBusinessByUser(ownerId);
  if (!business) return false;
  const { data, error } = await admin()
    .from("employer_blocked_applicants")
    .delete()
    .eq("business_id", business.id)
    .eq("applicant_user_id", applicantUserId)
    .select("applicant_user_id");
  if (error && error.code !== "22P02") throw error;
  return (data ?? []).length > 0;
}
