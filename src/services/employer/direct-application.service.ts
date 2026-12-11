// src/services/employer/direct-application.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getJobApplicationRepository, getJobRepository, getResumeDetailRepository, getResumeRepository, getResumeTemplateRepository } from "@/lib/repositories";
import { buildResumeSnapshot, type EmployerResumeSnapshot } from "@/lib/employer/resume-snapshot";
import { canApply, canChangeApplicantStatus, snapshotPurgeAfter } from "@/lib/employer/rules";
import { DIRECT_APPLY_CONSENT_VERSION } from "@/lib/employer/constants";
import { getBusinessByUser } from "./employer-business.service";
import { isBusinessBlockedByUser } from "./blocked-business.service";
import { isApplicantBlockedByBusiness } from "./blocked-applicant.service";

export type DirectApplicationStatus = "submitted" | "viewed" | "contacted" | "hired" | "rejected" | "cancelled";

export interface DirectApplication {
  id: string;
  jobId: string;
  applicantUserId: string;
  resumeId: string | null;
  snapshot: EmployerResumeSnapshot | null;
  status: DirectApplicationStatus;
  employerViewedAt: string | null;
  createdAt: string;
}

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

function mapApp(r: Record<string, unknown>): DirectApplication {
  return {
    id: String(r.id),
    jobId: String(r.job_id),
    applicantUserId: String(r.applicant_user_id),
    resumeId: (r.resume_id as string | null) ?? null,
    snapshot: (r.resume_snapshot as EmployerResumeSnapshot | null) ?? null,
    status: r.status as DirectApplicationStatus,
    employerViewedAt: (r.employer_viewed_at as string | null) ?? null,
    createdAt: String(r.created_at),
  };
}

export async function getMyDirectApplication(userId: string, jobId: string): Promise<DirectApplication | null> {
  const { data, error } = await admin()
    .from("direct_applications")
    .select("*")
    .eq("job_id", jobId)
    .eq("applicant_user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapApp(data as Record<string, unknown>) : null;
}

export async function listMyDirectApplications(userId: string): Promise<DirectApplication[]> {
  const { data, error } = await admin()
    .from("direct_applications")
    .select("id, job_id, applicant_user_id, resume_id, status, employer_viewed_at, created_at")
    .eq("applicant_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => mapApp({ ...r, resume_snapshot: null }));
}

export async function submitDirectApplication(
  userId: string,
  jobId: string,
  resumeId: string,
  consented: boolean,
): Promise<{ ok: true } | { ok: false; reason: "no_consent" | "closed" | "own_job" | "blocked" | "no_resume" | "already" }> {
  if (!consented) return { ok: false, reason: "no_consent" };
  const job = await getJobRepository().findById(jobId).catch(() => null);
  const now = new Date();
  if (!job || !canApply(job, now)) return { ok: false, reason: "closed" };
  if (job.ownerUserId === userId) return { ok: false, reason: "own_job" };
  // 차단한 사장님 공고는 화면에서 지원 단추를 숨기지만, 옛 화면 · 직접 요청도 서버에서 막는다.
  if (job.employerBusinessId && (await isBusinessBlockedByUser(userId, job.employerBusinessId))) return { ok: false, reason: "blocked" };
  // 사장님이 이 지원자를 차단했으면(0126) 마감된 공고처럼 막는다. 차단 사실은 지원자에게 알리지 않는다.
  if (job.employerBusinessId && (await isApplicantBlockedByBusiness(job.employerBusinessId, userId))) return { ok: false, reason: "closed" };
  const existing = await getMyDirectApplication(userId, jobId);
  if (existing && existing.status !== "cancelled") return { ok: false, reason: "already" };
  const resume = await getResumeRepository().findById(resumeId).catch(() => null);
  if (!resume || resume.userId !== userId) return { ok: false, reason: "no_resume" };
  const children = await getResumeDetailRepository().getDetailChildren(resumeId);
  // 양식 조회가 실패하면 기본 순서(모든 항목)로 넘어가 양식에 없는 항목까지 보낼 수 있어 오류를 그대로 올린다.
  const template = resume.templateId ? await getResumeTemplateRepository().findById(resume.templateId) : null;
  const snapshot = buildResumeSnapshot(resume, children, now, template?.sections);

  const row = {
    job_id: jobId,
    applicant_user_id: userId,
    resume_id: resumeId,
    resume_snapshot: snapshot,
    consented_at: now.toISOString(),
    consent_text_version: DIRECT_APPLY_CONSENT_VERSION,
    status: "submitted",
    employer_viewed_at: null,
    status_changed_at: now.toISOString(),
    snapshot_purge_after: snapshotPurgeAfter(job.applyDeadline ?? null, now),
    snapshot_purged_at: null,
  };
  if (existing) {
    // 취소된 행만 되살린다. 그 사이 다시 지원이 들어갔다면(0행) 이미 지원한 것으로 본다.
    const { data: revived, error: upErr } = await admin()
      .from("direct_applications")
      .update({ ...row, created_at: now.toISOString() })
      .eq("id", existing.id)
      .eq("status", "cancelled")
      .select("id");
    if (upErr) throw upErr;
    if ((revived ?? []).length === 0) return { ok: false, reason: "already" };
  } else {
    const { error } = await admin().from("direct_applications").insert(row);
    if (error?.code === "23505") return { ok: false, reason: "already" };
    if (error) throw error;
  }
  // 마이페이지 "지원한 공고"가 한곳에서 보이게 자기 기록 표에도 남긴다.
  await getJobApplicationRepository().upsert(userId, jobId, "applied").catch(() => {});
  return { ok: true };
}

export async function cancelDirectApplication(userId: string, jobId: string): Promise<boolean> {
  const { data, error } = await admin()
    .from("direct_applications")
    .update({ status: "cancelled", resume_snapshot: null, snapshot_purged_at: new Date().toISOString(), status_changed_at: new Date().toISOString() })
    .eq("job_id", jobId)
    .eq("applicant_user_id", userId)
    .neq("status", "cancelled")
    .select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) await getJobApplicationRepository().remove(userId, jobId).catch(() => false);
  return (data ?? []).length > 0;
}

async function ownsJob(ownerId: string, jobId: string): Promise<boolean> {
  const { data } = await admin().from("jobs").select("id").eq("id", jobId).eq("owner_user_id", ownerId).maybeSingle();
  return Boolean(data);
}

/** 이용 제한을 받은 사업자는 지원자 정보를 볼 수 없다(제한 뒤에도 개인정보를 계속 보게 두지 않는다). */
export async function isEmployerBlocked(ownerId: string): Promise<boolean> {
  const business = await getBusinessByUser(ownerId);
  return Boolean(business?.blockedAt);
}

export async function listApplicantsForJob(ownerId: string, jobId: string): Promise<DirectApplication[] | null> {
  if (!(await ownsJob(ownerId, jobId))) return null;
  if (await isEmployerBlocked(ownerId)) return null;
  const { data, error } = await admin()
    .from("direct_applications")
    .select("*")
    .eq("job_id", jobId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(mapApp);
}

/** 이 사장님 공고에 들어온 (취소 안 된) 지원. 남의 지원 · 이용 제한이면 null. 신고 · 차단(blocked-applicant.service)도 쓴다 */
export async function ownedApplication(ownerId: string, applicationId: string): Promise<DirectApplication | null> {
  const { data, error } = await admin().from("direct_applications").select("*").eq("id", applicationId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const app = mapApp(data as Record<string, unknown>);
  if (app.status === "cancelled" || !(await ownsJob(ownerId, app.jobId))) return null;
  if (await isEmployerBlocked(ownerId)) return null;
  return app;
}

export async function openApplicant(ownerId: string, applicationId: string): Promise<DirectApplication | null> {
  const app = await ownedApplication(ownerId, applicationId);
  if (!app) return null;
  if (app.status === "submitted") {
    const now = new Date().toISOString();
    const { error } = await admin()
      .from("direct_applications")
      .update({ status: "viewed", employer_viewed_at: now, status_changed_at: now })
      .eq("id", app.id)
      .eq("status", "submitted");
    if (error) throw error;
    return { ...app, status: "viewed", employerViewedAt: now };
  }
  return app;
}

/** 사장님이 고를 수 있는 상태. 열람(viewed)은 "연락함"을 다시 눌러 되돌릴 때만 쓴다(정책 5). */
export const EMPLOYER_SETTABLE_STATUSES = ["viewed", "contacted", "hired", "rejected"] as const;
export type EmployerSettableStatus = (typeof EMPLOYER_SETTABLE_STATUSES)[number];

export async function setApplicationStatus(
  ownerId: string,
  applicationId: string,
  status: EmployerSettableStatus,
): Promise<boolean> {
  // 부르는 쪽이 검사하지 않아도 사장님이 바꿀 수 있는 상태만 받는다.
  if (!(EMPLOYER_SETTABLE_STATUSES as readonly string[]).includes(status)) return false;
  const app = await ownedApplication(ownerId, applicationId);
  if (!app) return false;
  // 정책 5: 합격 · 불합격 뒤에는 못 바꾸고, 연락함 → 열람만 되돌릴 수 있다.
  if (!canChangeApplicantStatus(app.status, status)) return false;
  const { data, error } = await admin()
    .from("direct_applications")
    .update({ status, status_changed_at: new Date().toISOString(), employer_viewed_at: app.employerViewedAt ?? new Date().toISOString() })
    .eq("id", app.id)
    // 읽은 뒤 다른 창에서 합격 · 취소가 먼저 됐으면 덮어쓰지 않는다.
    .eq("status", app.status)
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) return false;
  // 자기 기록 표도 같은 상태로 맞춘다(채용 확정이면 hired, 그 밖에는 applied).
  await getJobApplicationRepository()
    .upsert(app.applicantUserId, app.jobId, status === "hired" ? "hired" : "applied")
    .catch(() => {});
  return true;
}
