// src/services/employer/employer-job.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getJobRepository } from "@/lib/repositories";
import { toJobRow, validateEmployerJobForm, type EmployerJobForm, type EmployerJobFormErrors } from "@/lib/employer/job-post";
import { canApply, editNeedsReview, hasAgreedEmployerRules, snapshotPurgeAfter } from "@/lib/employer/rules";
import { EMPLOYER_RULES_VERSION, EMPLOYER_SOURCE, PENDING_REVIEW } from "@/lib/employer/constants";
import { isCoveredByApproval, moderateJobPost, moderationFlagsDigest } from "@/lib/employer/moderation";
import { notifyOpsAfterResponse } from "@/services/ops-alert.service";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { REGION_LABELS } from "@/lib/labels";
import { geocodeAddress } from "@/services/job-geocode.service";
import { getBusinessByUser, type EmployerBusiness } from "./employer-business.service";
import type { Job } from "@/types";

export type EmployerJobResult =
  /** pending: 게시 전 거르기에서 확인 대기로 걸려 숨긴 채 저장됨(관리자 승인 뒤 게시) */
  | { ok: true; jobId: string; pending?: boolean }
  | {
      ok: false;
      errors?: EmployerJobFormErrors;
      reason?: "no_business" | "blocked" | "not_owner" | "hidden" | "closed" | "rules_required";
    };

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

/** 담당자 칸을 비우면 업체 정보의 공고 담당자 → 대표자 이름으로 채운다(정책 3). */
function withContactFallback(form: EmployerJobForm, business: EmployerBusiness): EmployerJobForm {
  if (form.contactName.trim()) return form;
  return { ...form, contactName: business.defaultContactName ?? business.representativeName };
}

type Screened =
  | { ok: true; value: EmployerJobForm; flags: string[] }
  | { ok: false; result: Extract<EmployerJobResult, { ok: false }> };

/**
 * 칸 검증(최저시급 포함) → 게시 전 거르기. 막힘이면 걸린 칸에 쉬운 말 오류, 확인 대기면 flags 를 돌려준다.
 * 상호는 폼에서 고칠 수 없어 막지 않고 확인 대기로만 걸린다(moderation.ts). 주소는 연락처 규칙만 본다.
 */
function screenForm(form: EmployerJobForm, business: EmployerBusiness, now: Date): Screened {
  const v = validateEmployerJobForm(withContactFallback(form, business), now);
  if (!v.ok) return { ok: false, result: { ok: false, errors: v.errors } };
  const m = moderateJobPost({
    title: v.value.title,
    description: v.value.description,
    preferred: v.value.preferred,
    workDays: v.value.workDays,
    workHours: v.value.workHours,
    contactName: v.value.contactName,
    address: v.value.address,
    // 상세 주소는 사장님이 직접 쓰는 칸이라 글 칸과 같은 규칙(연락처 · 돈 요구 · 유흥 · 욕설 …)을 모두 본다
    addressDetail: v.value.addressDetail,
    businessName: business.businessName,
  });
  if (m.blocked.length > 0) return { ok: false, result: { ok: false, errors: m.errors } };
  return { ok: true, value: v.value, flags: m.flags };
}

/**
 * 확인 대기 공고가 생기면 운영자에게 알린다. 응답 뒤(after)에 보내고, 알림 실패는 저장에 영향 없음.
 * 같은 공고 · 같은 걸린 말은 30일에 한 번 — 걸린 말이 바뀌면(요약값이 달라지면) 다시 알린다.
 */
function alertPendingReview(jobId: string, title: string, flags: string[]): void {
  notifyOpsAfterResponse(
    `employer-pending:${jobId}:${moderationFlagsDigest(flags)}`,
    `[바로취업] 사장님 공고 확인 대기: "${title.slice(0, 30)}" (${flags.slice(0, 3).map((f) => (f.length > 40 ? `${f.slice(0, 40)}…` : f)).join(", ")}) — 관리자 › 사장님 공고에서 승인해 주세요.`,
    24 * 30,
  );
}

function checkBusiness(business: EmployerBusiness | null): Extract<EmployerJobResult, { ok: false }> | null {
  if (!business) return { ok: false, reason: "no_business" };
  if (business.blockedAt) return { ok: false, reason: "blocked" };
  // 사장님 이용 규칙 동의 전이면 저장하지 않는다(설계 4-4 — 기존 사업자는 화면에서 동의 체크를 띄운다).
  if (!hasAgreedEmployerRules(business, EMPLOYER_RULES_VERSION)) return { ok: false, reason: "rules_required" };
  return null;
}

export async function getOwnedJob(userId: string, jobId: string): Promise<Job | null> {
  const job = await getJobRepository().findById(jobId).catch(() => null);
  return job && job.ownerUserId === userId ? job : null;
}

export async function createEmployerJob(userId: string, form: EmployerJobForm): Promise<EmployerJobResult> {
  const business = await getBusinessByUser(userId);
  const refused = checkBusiness(business);
  if (refused || !business) return refused ?? { ok: false, reason: "no_business" };
  const now = new Date();
  const screened = screenForm(form, business, now);
  if (!screened.ok) return screened.result;
  const { value, flags } = screened;
  const pending = flags.length > 0;
  const row = toJobRow(
    value,
    { userId, businessId: business.id, businessName: business.businessName, businessNumber: business.businessNumber },
    now,
  );
  const coords = await coordsFor(value.address);
  const { data, error } = await admin()
    .from("jobs")
    .insert({
      ...row,
      ...(coords ?? {}),
      // 확인 대기: 숨긴 채 저장하고 관리자 승인(숨김 풀기) 뒤 게시한다.
      ...(pending ? { hidden_reason: PENDING_REVIEW, is_active: false, moderation_flags: flags } : { moderation_flags: null }),
    })
    .select("id")
    .single();
  if (error) throw error;
  const jobId = String((data as { id: string }).id);
  if (pending) alertPendingReview(jobId, value.title, flags);
  return { ok: true, jobId, pending };
}

export async function updateEmployerJob(userId: string, jobId: string, form: EmployerJobForm): Promise<EmployerJobResult> {
  const existing = await getOwnedJob(userId, jobId);
  if (!existing) return { ok: false, reason: "not_owner" };
  const business = await getBusinessByUser(userId);
  const refused = checkBusiness(business);
  if (refused || !business) return refused ?? { ok: false, reason: "no_business" };
  const now = new Date();
  // 마감 · 숨김 글은 수정으로 다시 게시되면 안 된다(마감일을 새로 골라야 저장되므로). 다시 올리기로 보낸다.
  // 다만 확인 대기(pending_review) 글은 사장님이 걸린 말을 고칠 수 있게 수정을 받는다(마감 · 직접 마감 글은 제외).
  const wasPending = existing.hiddenReason === PENDING_REVIEW;
  if (existing.hiddenReason && !wasPending) return { ok: false, reason: "hidden" };
  const open = wasPending
    ? !existing.closedAt && canApply({ ...existing, isActive: true, hiddenReason: undefined }, now)
    : canApply(existing, now);
  if (!open) return { ok: false, reason: "closed" };
  const screened = screenForm(form, business, now);
  if (!screened.ok) return screened.result;
  const { value, flags } = screened;
  // 관리자가 이미 승인한 걸린 말뿐이고 걸린 칸의 글도 그대로면 다시 숨기지 않는다(승인 뒤 다른 칸만 고친 경우).
  // 확인 대기였던 글은 걸린 말이 남아 있으면 계속 확인 대기(관리자 승인으로만 풀린다).
  const pending = editNeedsReview({
    flags,
    approved: existing.moderationApprovedFlags,
    wasPending,
    before: jobToForm(existing) as unknown as Record<string, unknown>,
    after: value as unknown as Record<string, unknown>,
  });
  const row = toJobRow(
    value,
    { userId, businessId: business.id, businessName: business.businessName, businessNumber: business.businessNumber },
    now,
  );
  // 처음 올린 시각 · 게시 상태는 유지한다(수정이 마감 · 숨김을 풀지 않게).
  delete row.posted_at;
  delete row.status;
  delete row.is_active;
  delete row.closed_at;
  // 게시 상태 바꾸기는 거르기 결과에만 따른다:
  // 걸리면 확인 대기로 숨기고, 확인 대기였던 글이 깨끗해지면 처음 올릴 때처럼 바로 게시한다.
  const state = pending
    ? { hidden_reason: PENDING_REVIEW, is_active: false, moderation_flags: flags }
    : wasPending
      ? { hidden_reason: null, is_active: true, moderation_flags: null }
      : { moderation_flags: null };
  const { data: updated, error } = await admin()
    .from("jobs")
    .update({ ...row, ...state })
    .eq("id", jobId)
    .eq("owner_user_id", userId)
    // 조회와 저장 사이에 신고 · 관리자 숨김이 걸렸으면 덮어쓰지 않는다.
    .or(`hidden_reason.is.null,hidden_reason.eq.${PENDING_REVIEW}`)
    .is("closed_at", null)
    .select("id");
  if (error) throw error;
  if ((updated ?? []).length === 0) return { ok: false, reason: "hidden" };
  await pullPurgeEarlier(jobId, typeof row.apply_deadline === "string" ? row.apply_deadline : null, now);
  // 주소가 바뀌면 트리거(trg_jobs_reset_coords)가 좌표를 비운다 → 주소 변경과 따로 좌표를 다시 넣는다.
  if (existing.address !== value.address) {
    const coords = await coordsFor(value.address);
    if (coords) {
      const { error: coordsError } = await admin().from("jobs").update(coords).eq("id", jobId).eq("owner_user_id", userId);
      if (coordsError) console.error("[employer] coords update failed", { jobId, error: coordsError.message });
    }
  }
  if (pending) alertPendingReview(jobId, value.title, flags);
  return { ok: true, jobId, pending };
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
  const refused = checkBusiness(business);
  if (refused || !business) return refused ?? { ok: false, reason: "no_business" };
  const now = new Date();
  // 다시 올리기도 처음 올릴 때와 같은 거르기를 한다(규칙이 생기기 전에 올린 글 · 규칙이 바뀐 뒤의 글).
  const screened = screenForm({ ...jobToForm(job), deadline }, business, now);
  if (!screened.ok) return screened.result;
  const { flags } = screened;
  const pending = !isCoveredByApproval(flags, job.moderationApprovedFlags);
  // 조회와 저장 사이에 숨김(신고 · 관리자)이 걸리면 풀지 않는다.
  const { data: reopened, error } = await admin()
    .from("jobs")
    .update({
      closed_at: null,
      apply_deadline: `${deadline}T00:00:00.000Z`,
      // 확인 대기로 걸리면 숨긴 채 다시 열고(관리자 승인 뒤 게시), 아니면 바로 게시한다.
      ...(pending
        ? { is_active: false, hidden_reason: PENDING_REVIEW, moderation_flags: flags }
        : { is_active: true, moderation_flags: null }),
    })
    .eq("id", jobId)
    .eq("owner_user_id", userId)
    .is("hidden_reason", null)
    .select("id");
  if (error) throw error;
  if ((reopened ?? []).length === 0) return { ok: false, reason: "hidden" };
  await pullPurgeEarlier(jobId, `${deadline}T00:00:00.000Z`, now);
  if (pending) alertPendingReview(jobId, job.title, flags);
  return { ok: true, jobId, pending };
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
    addressDetail: job.addressDetail ?? "",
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
