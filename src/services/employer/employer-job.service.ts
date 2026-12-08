// src/services/employer/employer-job.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getJobRepository } from "@/lib/repositories";
import { toJobRow, validateEmployerJobForm, type EmployerJobForm, type EmployerJobFormErrors } from "@/lib/employer/job-post";
import { canApply, snapshotPurgeAfter } from "@/lib/employer/rules";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { REGION_LABELS } from "@/lib/labels";
import { geocodeAddress } from "@/services/job-geocode.service";
import { getBusinessByUser } from "./employer-business.service";
import type { Job } from "@/types";

export type EmployerJobResult =
  | { ok: true; jobId: string }
  | { ok: false; errors?: EmployerJobFormErrors; reason?: "no_business" | "blocked" | "not_owner" | "hidden" | "closed" };

export interface EmployerJobListItem {
  job: Job;
  applicantCount: number;
  newCount: number;
}

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

/** 근무지 좌표. 카카오 키가 없거나 못 찾으면 비워 두고, 매일 도는 geocode-jobs 크론이 채운다. */
async function coordsFor(address: string): Promise<{ lat: number; lng: number } | null> {
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  if (!key) return null;
  const r = await geocodeAddress(address, key).catch(() => null);
  return r && r.status === "ok" ? { lat: r.lat, lng: r.lng } : null;
}

/** 공고의 마감일이 앞당겨지거나 닫히면 지원서 사본 보관 기한도 그에 맞춰 앞으로 당긴다(늦추지는 않는다). */
async function pullPurgeEarlier(jobId: string, deadline: string | null, now: Date): Promise<void> {
  const x = snapshotPurgeAfter(deadline, now);
  const { error } = await admin()
    .from("direct_applications")
    .update({ snapshot_purge_after: x })
    .eq("job_id", jobId)
    .gt("snapshot_purge_after", x);
  // 공고 저장은 이미 끝났으므로 실패해도 사용자에게 오류로 돌려주지 않는다(마감 · 사본 삭제는 하루 1번 정리가 다시 챙긴다).
  if (error) console.error("[employer] 사본 보관 기한 앞당기기 실패", error);
}

export async function getOwnedJob(userId: string, jobId: string): Promise<Job | null> {
  const job = await getJobRepository().findById(jobId).catch(() => null);
  return job && job.ownerUserId === userId ? job : null;
}

export async function createEmployerJob(userId: string, form: EmployerJobForm): Promise<EmployerJobResult> {
  const business = await getBusinessByUser(userId);
  if (!business) return { ok: false, reason: "no_business" };
  if (business.blockedAt) return { ok: false, reason: "blocked" };
  const now = new Date();
  const v = validateEmployerJobForm(form, now);
  if (!v.ok) return { ok: false, errors: v.errors };
  const row = toJobRow(
    v.value,
    { userId, businessId: business.id, businessName: business.businessName, businessNumber: business.businessNumber },
    now,
  );
  const coords = await coordsFor(v.value.address);
  const { data, error } = await admin()
    .from("jobs")
    .insert({ ...row, ...(coords ?? {}) })
    .select("id")
    .single();
  if (error) throw error;
  return { ok: true, jobId: String((data as { id: string }).id) };
}

export async function updateEmployerJob(userId: string, jobId: string, form: EmployerJobForm): Promise<EmployerJobResult> {
  const existing = await getOwnedJob(userId, jobId);
  if (!existing) return { ok: false, reason: "not_owner" };
  const business = await getBusinessByUser(userId);
  if (!business) return { ok: false, reason: "no_business" };
  if (business.blockedAt) return { ok: false, reason: "blocked" };
  const now = new Date();
  // 마감 · 숨김 글은 수정으로 다시 게시되면 안 된다(마감일을 새로 골라야 저장되므로). 다시 올리기로 보낸다.
  if (existing.hiddenReason) return { ok: false, reason: "hidden" };
  if (!canApply(existing, now)) return { ok: false, reason: "closed" };
  const v = validateEmployerJobForm(form, now);
  if (!v.ok) return { ok: false, errors: v.errors };
  const row = toJobRow(
    v.value,
    { userId, businessId: business.id, businessName: business.businessName, businessNumber: business.businessNumber },
    now,
  );
  // 처음 올린 시각 · 게시 상태는 유지한다(수정이 마감 · 숨김을 풀지 않게).
  delete row.posted_at;
  delete row.status;
  delete row.is_active;
  delete row.closed_at;
  const { data: updated, error } = await admin()
    .from("jobs")
    .update(row)
    .eq("id", jobId)
    .eq("owner_user_id", userId)
    .is("hidden_reason", null)
    .select("id");
  if (error) throw error;
  if ((updated ?? []).length === 0) return { ok: false, reason: "hidden" };
  await pullPurgeEarlier(jobId, typeof row.apply_deadline === "string" ? row.apply_deadline : null, now);
  // 주소가 바뀌면 트리거(trg_jobs_reset_coords)가 좌표를 비운다 → 주소 변경과 따로 좌표를 다시 넣는다.
  if (existing.address !== v.value.address) {
    const coords = await coordsFor(v.value.address);
    if (coords) {
      const { error: coordsError } = await admin().from("jobs").update(coords).eq("id", jobId).eq("owner_user_id", userId);
      if (coordsError) console.error("[employer] coords update failed", { jobId, error: coordsError.message });
    }
  }
  return { ok: true, jobId };
}

export async function closeEmployerJob(userId: string, jobId: string): Promise<boolean> {
  const now = new Date();
  const { data, error } = await admin()
    .from("jobs")
    .update({ is_active: false, closed_at: now.toISOString() })
    .eq("id", jobId)
    .eq("owner_user_id", userId)
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) return false;
  await pullPurgeEarlier(jobId, null, now);
  return true;
}

export async function reopenEmployerJob(userId: string, jobId: string, deadline: string): Promise<EmployerJobResult> {
  const job = await getOwnedJob(userId, jobId);
  if (!job) return { ok: false, reason: "not_owner" };
  if (job.hiddenReason) return { ok: false, reason: "hidden" };
  const business = await getBusinessByUser(userId);
  if (!business) return { ok: false, reason: "no_business" };
  if (business.blockedAt) return { ok: false, reason: "blocked" };
  const form = { ...jobToForm(job), deadline };
  const v = validateEmployerJobForm(form, new Date());
  if (!v.ok) return { ok: false, errors: v.errors };
  // 조회와 저장 사이에 숨김(신고 · 관리자)이 걸리면 풀지 않는다.
  const { data: reopened, error } = await admin()
    .from("jobs")
    .update({ is_active: true, closed_at: null, apply_deadline: `${deadline}T00:00:00.000Z` })
    .eq("id", jobId)
    .eq("owner_user_id", userId)
    .is("hidden_reason", null)
    .select("id");
  if (error) throw error;
  if ((reopened ?? []).length === 0) return { ok: false, reason: "hidden" };
  await pullPurgeEarlier(jobId, `${deadline}T00:00:00.000Z`, new Date());
  return { ok: true, jobId };
}

export async function listEmployerJobs(userId: string): Promise<EmployerJobListItem[]> {
  const db = admin();
  const { data: ids, error } = await db
    .from("jobs")
    .select("id")
    .eq("owner_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  const jobIds = ((ids ?? []) as { id: string }[]).map((r) => r.id);
  if (jobIds.length === 0) return [];
  // PostgREST 는 한 번에 1000행까지만 주므로 끝까지 나눠 읽어야 지원자 수가 정확하다.
  const loadApps = async () => {
    const all: { job_id: string; status: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: appsError } = await db
        .from("direct_applications")
        .select("job_id, status")
        .in("job_id", jobIds)
        .neq("status", "cancelled")
        .order("id")
        .range(from, from + 999);
      if (appsError) throw appsError;
      const page = (data ?? []) as { job_id: string; status: string }[];
      all.push(...page);
      if (page.length < 1000) return all;
    }
  };
  const [jobs, rows] = await Promise.all([
    Promise.all(jobIds.map((id) => getJobRepository().findById(id).catch(() => null))),
    loadApps(),
  ]);
  return jobs
    .filter((j): j is Job => j !== null)
    .map((job) => ({
      job,
      applicantCount: rows.filter((r) => r.job_id === job.id).length,
      newCount: rows.filter((r) => r.job_id === job.id && r.status === "submitted").length,
    }));
}

/**
 * 숨긴 사장님 공고(신고 · 관리자 · 차단 · 탈퇴). 일자리 목록은 게시 중인 공고만 보여 숨긴 공고가 아무에게도 안 나오므로,
 * 테스트 계정(profiles.is_test)이 시험 공고를 목록에서 찾을 수 있게 따로 불러온다. 부르는 쪽이 테스트 계정인지 확인한다.
 */
export async function listHiddenEmployerJobs(limit = 12): Promise<Job[]> {
  const { data, error } = await admin()
    .from("jobs")
    .select("id")
    .eq("external_source", EMPLOYER_SOURCE)
    .not("hidden_reason", "is", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  const jobs = await Promise.all(
    ((data ?? []) as { id: string }[]).map((r) => getJobRepository().findById(r.id).catch(() => null)),
  );
  return jobs.filter((j): j is Job => j !== null);
}

/** 수정 화면 초기값. 지역은 시 · 도 이름으로 되돌린다(우편번호 위젯 값과 같은 꼴). */
export function jobToForm(job: Job): EmployerJobForm {
  const categoryKey = JOB_CATEGORY_GROUPS.find((g) => g.prefixes[0] === job.jobCategory)?.key ?? "other";
  const salaryType = (["hourly", "daily", "monthly"] as const).find((t) => t === job.salaryType) ?? "monthly";
  const workType = (["full_time", "part_time", "contract", "daily"] as const).find((t) => t === job.workType) ?? "part_time";
  return {
    title: job.title,
    categoryKey,
    address: job.address ?? "",
    sido: REGION_LABELS[job.region] ?? "",
    sigungu: job.regionSigungu ?? "",
    workType,
    salaryType,
    salaryAmount: job.salaryMin ?? 0,
    workDays: job.workDays ?? "",
    workHours: job.workHours ?? "",
    description: job.description ?? "",
    preferred: job.requirements ?? "",
    midlifeWelcome: Boolean(job.recommendedAgeGroups?.some((g) => g === "50s" || g === "60s")),
    careerAny: job.isBeginnerFriendly,
    deadline: job.applyDeadline ? job.applyDeadline.slice(0, 10) : "",
    contactName: job.contactName ?? "",
  };
}
