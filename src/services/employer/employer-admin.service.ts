import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { EMPLOYER_SOURCE, PENDING_REVIEW } from "@/lib/employer/constants";
import { canApply, newBusinessNameFor, pendingApprovalPatch, unreviewedBusinessNameFlags } from "@/lib/employer/rules";

export interface AdminEmployerJobRow {
  jobId: string;
  title: string;
  createdAt: string;
  isActive: boolean;
  hiddenReason: string | null;
  businessId: string | null;
  /** 공고에 적힌 상호(jobs.company_name) */
  businessName: string;
  /**
   * 지금 사업자 상호(employer_businesses.business_name)가 공고 상호와 다를 때 그 상호, 같거나 사업자가 없으면 null.
   * 사업자 다시 확인으로 바꾼 상호가 확인 대기에 걸리면 공고 상호는 그대로 두므로 다를 수 있다(관리자 화면에 "새 상호: ○○").
   * 승인하면 공고 상호를 이것으로 맞춘다.
   */
  newBusinessName: string | null;
  businessBlocked: boolean;
  /** 사장님이 탈퇴해 주인이 비었다(트리거가 기존 숨김 사유를 남기므로 사유만으로는 알 수 없다). */
  ownerWithdrawn: boolean;
  reportCount: number;
  applicantCount: number;
  /** 올린 지 24시간 안 */
  isNew: boolean;
  /** 게시 전 거르기에서 확인 대기로 걸림(관리자 승인 뒤 게시) */
  pendingReview: boolean;
  /** 확인 대기로 걸린 말("종류:칸:걸린 말") */
  moderationFlags: string[];
}

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

type JobRow = {
  id: string;
  title: string;
  created_at: string;
  is_active: boolean;
  hidden_reason: string | null;
  employer_business_id: string | null;
  company_name: string;
  owner_user_id: string | null;
  moderation_flags: string[] | null;
  closed_at: string | null;
  apply_deadline: string | null;
};

const JOB_COLUMNS =
  "id, title, created_at, is_active, hidden_reason, employer_business_id, company_name, owner_user_id, moderation_flags, closed_at, apply_deadline";
const CHUNK = 100;
const PAGE = 1000;

/** ids 를 100개씩 끊어 .in() 으로 조회하고, 각 조각은 1000건씩 .range() 로 끝까지 읽는다(PostgREST 1000건 상한 대응). */
async function fetchJobIdRows(
  ids: string[],
  build: (chunk: string[], from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<{ job_id: string }[]> {
  const out: { job_id: string }[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await build(chunk, from, from + PAGE - 1);
      if (error) throw error;
      const rows = (data ?? []) as { job_id: string }[];
      out.push(...rows);
      if (rows.length < PAGE) break;
    }
  }
  return out;
}

/**
 * 사장님 보드 공고를 최신순 300건 + (그보다 오래됐어도) 숨김 · 처리 안 된 신고가 있는 글.
 * 사업자 차단 여부 · 처리 안 된 신고 수 · 지원자 수를 붙인다.
 */
export async function listEmployerJobsForAdmin(): Promise<AdminEmployerJobRow[]> {
  const db = admin();
  const [recentRes, hiddenRes, openReportRows] = await Promise.all([
    db
      .from("jobs")
      .select(JOB_COLUMNS)
      .eq("external_source", EMPLOYER_SOURCE)
      .order("created_at", { ascending: false })
      .limit(300),
    db
      .from("jobs")
      .select(JOB_COLUMNS)
      .eq("external_source", EMPLOYER_SOURCE)
      .not("hidden_reason", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000),
    (async () => {
      const out: { job_id: string }[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db
          .from("job_reports")
          .select("job_id")
          .is("handled_at", null)
          .order("id")
          .range(from, from + PAGE - 1);
        if (error) throw error;
        const rows = (data ?? []) as { job_id: string }[];
        out.push(...rows);
        if (rows.length < PAGE) break;
      }
      return out;
    })(),
  ]);
  if (recentRes.error) throw recentRes.error;
  if (hiddenRes.error) throw hiddenRes.error;
  const byId = new Map<string, JobRow>();
  for (const r of [...((recentRes.data ?? []) as JobRow[]), ...((hiddenRes.data ?? []) as JobRow[])]) byId.set(r.id, r);
  // 처리 안 된 신고가 있는 글 중 위 두 묶음에 없는 것(오래된 글)을 더 가져온다.
  const missingReported = [...new Set(openReportRows.map((r) => r.job_id))].filter((id) => !byId.has(id));
  for (let i = 0; i < missingReported.length; i += CHUNK) {
    const { data, error } = await db
      .from("jobs")
      .select(JOB_COLUMNS)
      .eq("external_source", EMPLOYER_SOURCE)
      .in("id", missingReported.slice(i, i + CHUNK));
    if (error) throw error;
    for (const r of (data ?? []) as JobRow[]) byId.set(r.id, r);
  }
  // 확인 대기 글을 맨 위로(관리자가 먼저 승인 · 반려하게), 그 안에서는 오래된 것부터, 나머지는 최신순.
  // 주인이 없거나(탈퇴) 마감된 확인 대기 글은 승인해도 게시되지 않으므로 위로 올리지 않는다.
  const now = new Date();
  const needsReview = (r: JobRow) =>
    r.hidden_reason === PENDING_REVIEW &&
    Boolean(r.owner_user_id) &&
    !r.closed_at &&
    canApply({ isActive: true, hiddenReason: null, applyDeadline: r.apply_deadline, externalSource: EMPLOYER_SOURCE }, now);
  const rows = [...byId.values()].sort((x, y) => {
    const px = needsReview(x) ? 1 : 0;
    const py = needsReview(y) ? 1 : 0;
    if (px !== py) return py - px;
    return px ? x.created_at.localeCompare(y.created_at) : y.created_at.localeCompare(x.created_at);
  });
  const ids = rows.map((r) => r.id);
  const bizIds = [...new Set(rows.map((r) => r.employer_business_id).filter((x): x is string => Boolean(x)))];
  const [reportRows, appRows, bizInfo] = await Promise.all([
    fetchJobIdRows(ids, (chunk, from, to) =>
      db.from("job_reports").select("job_id").in("job_id", chunk).is("handled_at", null).order("id").range(from, to),
    ),
    fetchJobIdRows(ids, (chunk, from, to) =>
      db.from("direct_applications").select("job_id").in("job_id", chunk).neq("status", "cancelled").order("id").range(from, to),
    ),
    (async () => {
      const blockedSet = new Set<string>();
      const names = new Map<string, string>();
      for (let i = 0; i < bizIds.length; i += CHUNK) {
        const { data, error } = await db
          .from("employer_businesses")
          .select("id, blocked_at, business_name")
          .in("id", bizIds.slice(i, i + CHUNK));
        if (error) throw error;
        for (const b of (data ?? []) as { id: string; blocked_at: string | null; business_name: string | null }[]) {
          if (b.blocked_at) blockedSet.add(b.id);
          if (b.business_name) names.set(b.id, b.business_name);
        }
      }
      return { blockedSet, names };
    })(),
  ]);
  const tally = (list: { job_id: string }[] | null) => {
    const m = new Map<string, number>();
    for (const r of list ?? []) m.set(r.job_id, (m.get(r.job_id) ?? 0) + 1);
    return m;
  };
  const reportCounts = tally(reportRows);
  const appCounts = tally(appRows);
  const blocked = bizInfo.blockedSet;
  const dayAgo = Date.now() - 86_400_000;
  return rows.map((r) => ({
    jobId: r.id,
    title: r.title,
    createdAt: r.created_at,
    isActive: r.is_active,
    hiddenReason: r.hidden_reason,
    businessId: r.employer_business_id,
    businessName: r.company_name,
    newBusinessName: r.employer_business_id ? newBusinessNameFor(r.company_name, bizInfo.names.get(r.employer_business_id)) : null,
    businessBlocked: r.employer_business_id ? blocked.has(r.employer_business_id) : false,
    ownerWithdrawn: r.hidden_reason === "owner_withdrawn" || !r.owner_user_id,
    reportCount: reportCounts.get(r.id) ?? 0,
    applicantCount: appCounts.get(r.id) ?? 0,
    isNew: Date.parse(r.created_at) > dayAgo,
    pendingReview: r.hidden_reason === PENDING_REVIEW,
    moderationFlags: r.moderation_flags ?? [],
  }));
}

export interface AdminMutationResult {
  ok: boolean;
  message?: string;
}

/**
 * 관리자 숨김/해제.
 * 해제 순서: 신고를 처리됨으로 표시 → 숨김 사유 해제 → (사업자가 차단 중이면 다시 열지 않고 사유를 business_blocked 로 바꾼다).
 * 사장님이 탈퇴해 숨긴 글(owner_withdrawn)은 건드리지 않는다. 직접 마감한 글(closed_at)은 다시 열지 않는다.
 */
export async function setJobHidden(jobId: string, hidden: boolean, adminUserId?: string): Promise<AdminMutationResult> {
  const db = admin();
  const { data: job, error: jobError } = await db
    .from("jobs")
    .select("id, hidden_reason, employer_business_id, owner_user_id, company_name, moderation_flags, moderation_approved_flags")
    .eq("id", jobId)
    .eq("external_source", EMPLOYER_SOURCE)
    .maybeSingle();
  if (jobError) throw jobError;
  if (!job) return { ok: false, message: "공고를 찾을 수 없어요." };
  const current = job as {
    hidden_reason: string | null;
    employer_business_id: string | null;
    owner_user_id: string | null;
    company_name: string | null;
    moderation_flags: string[] | null;
    moderation_approved_flags: string[] | null;
  };
  // 탈퇴 트리거는 이미 있던 숨김 사유(신고 · 차단 등)를 그대로 두므로 주인이 빈 것으로도 탈퇴를 판단한다.
  if (current.hidden_reason === "owner_withdrawn" || !current.owner_user_id) {
    return { ok: false, message: "탈퇴한 사장님의 공고는 바꿀 수 없어요." };
  }

  if (hidden) {
    // 이미 다른 사유로 숨겨져 있으면 사유를 덮어쓰지 않는다(차단 사유가 관리자 숨김으로 바뀌면 차단 해제 때 되살아나지 않게).
    // 확인 대기 글을 내리면(반려) 관리자 숨김으로 바꾼다 — 사장님이 고쳐 저장해도 다시 게시되지 않는다.
    const { error } = await db
      .from("jobs")
      .update({ hidden_reason: "admin", is_active: false })
      .eq("id", jobId)
      .eq("external_source", EMPLOYER_SOURCE)
      .or(`hidden_reason.is.null,hidden_reason.eq.${PENDING_REVIEW}`);
    if (error) throw error;
    return { ok: true };
  }

  if (!current.hidden_reason) return { ok: false, message: "이미 보이는 상태예요." };

  let businessBlocked = false;
  let currentBusinessName: string | null = null;
  if (current.employer_business_id) {
    const { data: biz, error: bizError } = await db
      .from("employer_businesses")
      .select("blocked_at, business_name")
      .eq("id", current.employer_business_id)
      .maybeSingle();
    if (bizError) throw bizError;
    const b = biz as { blocked_at: string | null; business_name: string | null } | null;
    businessBlocked = Boolean(b?.blocked_at);
    currentBusinessName = b?.business_name ?? null;
  }

  // 승인하며 공고 상호를 새 상호로 바꾸는데 새 상호에 걸린 말이 이 공고의 확인 대기 사유에 없으면(다른 사유로 이미 확인 대기였던
  // 공고) 승인하지 않고 사유에 더한다 — 관리자 목록에 새 상호의 걸린 말이 보이고, 다시 승인하면 함께 승인된다.
  if (current.hidden_reason === PENDING_REVIEW) {
    const unreviewed = unreviewedBusinessNameFlags(
      { companyName: current.company_name, moderationFlags: current.moderation_flags },
      currentBusinessName,
    );
    if (unreviewed.length > 0) {
      const { error: flagError } = await db
        .from("jobs")
        .update({ moderation_flags: [...new Set([...(current.moderation_flags ?? []), ...unreviewed])] })
        .eq("id", jobId)
        .eq("external_source", EMPLOYER_SOURCE)
        .eq("hidden_reason", PENDING_REVIEW);
      if (flagError) throw flagError;
      return {
        ok: false,
        message: `새 상호 "${currentBusinessName?.trim()}"도 확인이 필요해요(${unreviewed.join(", ")}). 확인 사유를 보고 다시 승인해 주세요.`,
      };
    }
  }

  // 확인 대기 글을 승인하면 그때 걸린 말을 승인된 말로 남긴다(사장님이 다른 칸만 고쳐도 같은 말로 다시 숨겨지지 않게).
  // 공고 상호도 지금 사업자 상호로 맞춘다(사업자 다시 확인으로 바꾼 상호가 확인 대기에 걸려 공고에 아직 안 들어간 경우).
  const approval =
    current.hidden_reason === PENDING_REVIEW
      ? pendingApprovalPatch(
          { moderationFlags: current.moderation_flags, moderationApprovedFlags: current.moderation_approved_flags },
          currentBusinessName,
        )
      : {};

  // 1) 신고를 먼저 처리됨으로 표시한다. 이후 단계가 실패해도 신고가 열린 채 남아 다시 숨겨지지 않는다.
  const { error: reportError } = await db
    .from("job_reports")
    .update({ handled_at: new Date().toISOString(), handled_by: adminUserId ?? null })
    .eq("job_id", jobId)
    .is("handled_at", null);
  if (reportError) throw reportError;

  if (businessBlocked) {
    // 차단된 사업자의 글은 되살리지 않는다. 사유만 차단으로 바꿔 두면 차단을 풀 때 함께 되살아난다.
    const { error } = await db
      .from("jobs")
      .update({ hidden_reason: "business_blocked", is_active: false, ...approval })
      .eq("id", jobId)
      .eq("external_source", EMPLOYER_SOURCE);
    if (error) throw error;
    return { ok: true, message: "사업자가 차단된 상태라 공고는 계속 숨겨져 있어요." };
  }

  // 2) 숨김 사유 해제 → 3) 마감하지 않은 글만 다시 연다.
  const { error: clearError } = await db
    .from("jobs")
    .update({ hidden_reason: null, ...approval })
    .eq("id", jobId)
    .eq("external_source", EMPLOYER_SOURCE)
    .eq("hidden_reason", current.hidden_reason);
  if (clearError) throw clearError;
  const { error: activeError } = await db
    .from("jobs")
    .update({ is_active: true })
    .eq("id", jobId)
    .eq("external_source", EMPLOYER_SOURCE)
    .is("hidden_reason", null)
    .is("closed_at", null);
  if (activeError) throw activeError;
  return { ok: true };
}

/** 사업자 차단/해제. 차단하면 그 사업자의 열린 글을 모두 숨기고, 해제하면 차단으로 숨긴 글만 되살린다(직접 마감한 글 제외). */
export async function setBusinessBlocked(businessId: string, blocked: boolean, reason?: string): Promise<void> {
  const db = admin();
  const { error } = await db
    .from("employer_businesses")
    .update({
      blocked_at: blocked ? new Date().toISOString() : null,
      blocked_reason: blocked ? (reason ?? null) : null,
    })
    .eq("id", businessId);
  if (error) throw error;
  if (blocked) {
    const { error: hideError } = await db
      .from("jobs")
      .update({ hidden_reason: "business_blocked", is_active: false })
      .eq("employer_business_id", businessId)
      .is("hidden_reason", null);
    // 마감한 글도 숨긴다(링크 · 찜으로 들어와도 상호 · 담당자가 보이지 않게). 해제 때는 closed_at 없는 글만 다시 연다.
    if (hideError) throw hideError;
    return;
  }
  // 되살릴 글(차단으로 숨겼고 마감 안 한 글)을 먼저 정해 두고, 숨김 사유를 풀고, 그 글만 다시 연다.
  const { data: targets, error: targetError } = await db
    .from("jobs")
    .select("id")
    .eq("employer_business_id", businessId)
    .eq("hidden_reason", "business_blocked")
    .is("closed_at", null)
    .not("owner_user_id", "is", null);
  if (targetError) throw targetError;
  const targetIds = ((targets ?? []) as { id: string }[]).map((t) => t.id);
  const { error: clearError } = await db
    .from("jobs")
    .update({ hidden_reason: null })
    .eq("employer_business_id", businessId)
    .eq("hidden_reason", "business_blocked")
    // 탈퇴한 사장님의 글은 차단을 풀어도 숨긴 채로 둔다.
    .not("owner_user_id", "is", null);
  if (clearError) throw clearError;
  for (let i = 0; i < targetIds.length; i += CHUNK) {
    const { error: openError } = await db
      .from("jobs")
      .update({ is_active: true })
      .in("id", targetIds.slice(i, i + CHUNK))
      .is("hidden_reason", null)
      .is("closed_at", null);
    if (openError) throw openError;
  }
}
