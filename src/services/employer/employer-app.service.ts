// src/services/employer/employer-app.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { EMPLOYER_SOURCE, PENDING_REVIEW } from "@/lib/employer/constants";
import { moderateJobPost, moderationFlagsDigest } from "@/lib/employer/moderation";
import { notifyOpsAfterResponse } from "@/services/ops-alert.service";
import { normalizeShopPhone } from "@/lib/employer/app-view";
import { openDeadlineOrFilter, shouldHoldAfterReverify } from "@/lib/employer/rules";
import type { EmployerResumeSnapshot } from "@/lib/employer/resume-snapshot";
import { getBusinessByUser } from "./employer-business.service";
import { isEmployerBlocked, type DirectApplication, type DirectApplicationStatus } from "./direct-application.service";
import { fetchNtsStatus, NtsUnavailableError } from "./nts.service";

/*
  앱 사장님 화면(2026-12-10 대조표 작업 3~8)에서 새로 쓰는 읽기 · 저장. 웹 보드와 같은 표 · 같은 권한 확인을 쓴다.
  - 지원자: 내 모든 공고의 지원(취소 제외)을 한 번에. 이용 제한 사업자는 못 본다(웹 listApplicantsForJob 과 같은 규칙).
  - 업체 정보 · 알림 설정: employer_businesses 의 0120 칸. 0120 이 아직 없는 DB 에서는 읽기는 기본값, 저장은 "not_ready".
  - 사업자 다시 확인(정책 7): 같은 번호의 상호 · 대표자만 국세청 재조회 뒤 고친다. 번호 변경은 고객센터.
*/

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

export interface EmployerAppSettings {
  shopAddress: string;
  shopSido: string;
  shopSigungu: string;
  shopPhone: string;
  defaultContactName: string;
  notifyNewApplicant: boolean;
  notifyDeadline: boolean;
}

export const DEFAULT_EMPLOYER_APP_SETTINGS: EmployerAppSettings = {
  shopAddress: "",
  shopSido: "",
  shopSigungu: "",
  shopPhone: "",
  defaultContactName: "",
  notifyNewApplicant: true,
  notifyDeadline: true,
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** 업체 정보 · 알림 설정. 사업자가 없으면 null. select("*") 라 0120 전 DB 에서도 오류 없이 기본값이 나온다 */
export async function getEmployerAppSettings(userId: string): Promise<EmployerAppSettings | null> {
  const { data, error } = await admin().from("employer_businesses").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const r = data as Record<string, unknown>;
  return {
    shopAddress: str(r.shop_address),
    shopSido: str(r.shop_sido),
    shopSigungu: str(r.shop_sigungu),
    shopPhone: str(r.shop_phone),
    defaultContactName: str(r.default_contact_name),
    notifyNewApplicant: r.notify_new_applicant !== false,
    notifyDeadline: r.notify_deadline !== false,
  };
}

export type SaveSettingsResult = { ok: true } | { ok: false; reason: "no_business" | "invalid_phone" | "too_long" | "not_ready" };

/** 칸이 없는 DB(0120 적용 전): PostgREST 가 알 수 없는 칸(PGRST204) · Postgres 가 없는 칸(42703)이라고 돌려준다. 다른 오류는 던진다 */
function isMissingColumn(error: { code?: string }): boolean {
  return error.code === "PGRST204" || error.code === "42703";
}

async function updateBusiness(userId: string, patch: Record<string, unknown>): Promise<SaveSettingsResult> {
  const { data, error } = await admin().from("employer_businesses").update(patch).eq("user_id", userId).select("id");
  if (error) {
    if (isMissingColumn(error)) return { ok: false, reason: "not_ready" };
    throw error;
  }
  return (data ?? []).length > 0 ? { ok: true } : { ok: false, reason: "no_business" };
}

export async function saveEmployerShop(
  userId: string,
  input: { address: string; sido: string; sigungu: string; phone: string; contactName: string },
): Promise<SaveSettingsResult> {
  const phone = normalizeShopPhone(input.phone);
  if (phone === undefined) return { ok: false, reason: "invalid_phone" };
  const address = input.address.trim();
  const contact = input.contactName.trim();
  if (address.length > 200 || input.sido.trim().length > 30 || input.sigungu.trim().length > 30 || contact.length > 30) {
    return { ok: false, reason: "too_long" };
  }
  return updateBusiness(userId, {
    shop_address: address || null,
    // 주소를 지우면 시 · 도 · 시군구도 함께 지운다(공고 폼 미리 채움이 어긋나지 않게)
    shop_sido: address ? input.sido.trim() || null : null,
    shop_sigungu: address ? input.sigungu.trim() || null : null,
    shop_phone: phone,
    default_contact_name: contact || null,
  });
}

export async function saveEmployerNotify(userId: string, input: { newApplicant: boolean; deadline: boolean }): Promise<SaveSettingsResult> {
  return updateBusiness(userId, { notify_new_applicant: input.newApplicant === true, notify_deadline: input.deadline === true });
}

/* ---------- 지원자 ---------- */

/** 내 공고 id(최근 100개, 웹 보드 listEmployerJobs 와 같은 범위) */
async function ownedJobIds(ownerId: string, jobId?: string): Promise<string[]> {
  let q = admin().from("jobs").select("id").eq("owner_user_id", ownerId);
  if (jobId) q = q.eq("id", jobId);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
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

/** 한 번에 읽는 지원 수(한 쪽). limit 없이 부르면 이만큼씩 나눠 끝까지 읽는다 */
const APPLICANT_PAGE = 500;
/** 나눠 읽기의 안전 상한(공고 100개 기준으로 넉넉히). 넘으면 새것부터 이만큼만 보여 주고 로그로 알린다 */
const APPLICANT_MAX = 5000;

/**
 * 내 모든 공고(또는 jobId 하나)의 지원(취소 제외, 새것부터). 이용 제한 사업자면 null.
 * status 를 주면 그 상태만(홈 "새 지원자"는 submitted).
 */
export async function listApplicantsForOwner(
  ownerId: string,
  opts: { jobId?: string; status?: DirectApplicationStatus; limit?: number } = {},
): Promise<DirectApplication[] | null> {
  if (await isEmployerBlocked(ownerId)) return null;
  const ids = await ownedJobIds(ownerId, opts.jobId);
  if (ids.length === 0) return [];
  const want = Math.min(opts.limit ?? APPLICANT_MAX, APPLICANT_MAX);
  const rows: Record<string, unknown>[] = [];
  // PostgREST 한 번 응답 상한(1000)에 걸리지 않게 APPLICANT_PAGE 씩 나눠 읽는다. id 를 둘째 정렬로 둬 쪽 경계가 흔들리지 않게.
  while (rows.length < want) {
    const from = rows.length;
    const to = Math.min(from + APPLICANT_PAGE, want) - 1;
    let q = admin()
      .from("direct_applications")
      .select("id, job_id, applicant_user_id, resume_id, resume_snapshot, status, employer_viewed_at, created_at")
      .in("job_id", ids);
    q = opts.status ? q.eq("status", opts.status) : q.neq("status", "cancelled");
    const { data, error } = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to);
    if (error) throw error;
    const page = (data ?? []) as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < to - from + 1) break;
  }
  if (opts.limit === undefined && rows.length >= APPLICANT_MAX) {
    console.warn("[employer] 지원자가 상한을 넘어 새것부터 일부만 보여 줌", { ownerId, max: APPLICANT_MAX, jobId: opts.jobId ?? null });
  }
  return rows.map(mapApp);
}

/** 홈 "새 지원자"(아직 안 연 지원) 새것부터 limit 명 */
export async function listNewApplicantsForOwner(ownerId: string, limit: number): Promise<DirectApplication[]> {
  return (await listApplicantsForOwner(ownerId, { status: "submitted", limit })) ?? [];
}

/** 더보기 숫자 셋 중 "채용"(합격으로 알린 지원 수) */
export async function countHiredForOwner(ownerId: string): Promise<number> {
  const ids = await ownedJobIds(ownerId);
  if (ids.length === 0) return 0;
  const { count, error } = await admin()
    .from("direct_applications")
    .select("id", { count: "exact", head: true })
    .in("job_id", ids)
    .eq("status", "hired");
  if (error) throw error;
  return count ?? 0;
}

/* ---------- 사업자 다시 확인(정책 7) ---------- */

export type ReverifyFailure =
  | "no_business"
  | "blocked"
  | "invalid"
  /** 상호 · 대표자에 연락처 · 막기 말(유흥 · 돈 요구 등)이 들어 있음 */
  | "rejected"
  | "suspended"
  | "closed"
  | "unregistered"
  | "unavailable";

/**
 * 사업자 다시 확인. 새 상호 · 대표자도 공고와 같은 게시 전 거르기를 한다.
 * - 연락처 · 막기 규칙에 걸리면 저장하지 않는다(rejected). 대표자는 연락처 규칙만 보고, 상호의 성인 · 유흥 말("유흥식품")은
 *   실제 상호일 수 있어 막지 않고 확인 대기로 돌린다.
 * - 확인 대기 규칙에 걸리면 저장하되, 그 사업자의 게시 중 공고를 확인 대기로 돌리고 운영자에게 알린다(pending).
 *   이때 공고 상호(jobs.company_name)는 바꾸지 않는다 — 관리자 확인 전 새 상호가 구직자 화면에 나가지 않게.
 * - 걸리지 않을 때만 올려 둔 공고의 상호를 새 상호로 맞춘다.
 */
export async function reverifyBusiness(
  userId: string,
  input: { businessName: string; representativeName: string },
): Promise<{ ok: true; pending: boolean } | { ok: false; reason: ReverifyFailure }> {
  const business = await getBusinessByUser(userId);
  if (!business) return { ok: false, reason: "no_business" };
  if (business.blockedAt) return { ok: false, reason: "blocked" };
  const name = input.businessName.trim();
  const rep = input.representativeName.trim();
  if (!name || !rep || name.length > 60 || rep.length > 30) return { ok: false, reason: "invalid" };
  const screened = moderateJobPost({ businessName: name, representativeName: rep }, { blockBusinessName: true });
  if (screened.blocked.length > 0) return { ok: false, reason: "rejected" };
  const flags = screened.flags;
  let nts;
  try {
    nts = await fetchNtsStatus(business.businessNumber);
  } catch (e) {
    if (e instanceof NtsUnavailableError) {
      console.error("[employer] nts unavailable (reverify)", e.message);
      return { ok: false, reason: "unavailable" };
    }
    throw e;
  }
  if (nts.status !== "active") return { ok: false, reason: nts.status };
  const now = new Date().toISOString();
  const { error } = await admin()
    .from("employer_businesses")
    .update({ business_name: name, representative_name: rep, nts_status_code: nts.code, nts_tax_type: nts.taxType, verified_at: now })
    .eq("id", business.id)
    .is("blocked_at", null);
  if (error) throw error;
  if (flags.length > 0) {
    // 게시 중인 공고만 확인 대기로 돌린다(마감 · 마감일 지남 · 숨김 · 이미 확인 대기인 글은 그대로). 관리자가 승인하면 다시 게시된다.
    // 상호가 그대로이고 걸린 말이 그 공고에서 이미 승인된 것 안이면 다시 숨기지 않는다(대표자만 고친 경우 등).
    const nameChanged = name !== business.businessName;
    const { data: openJobs, error: openError } = await admin()
      .from("jobs")
      .select("id, moderation_approved_flags")
      .eq("owner_user_id", userId)
      .eq("external_source", EMPLOYER_SOURCE)
      .eq("is_active", true)
      .is("hidden_reason", null)
      .is("closed_at", null)
      .or(openDeadlineOrFilter(new Date()));
    if (openError) console.error("[employer] 다시 확인 뒤 게시 중 공고 읽기 실패", openError);
    const holdIds = ((openJobs ?? []) as { id: string; moderation_approved_flags: string[] | null }[])
      .filter((j) => shouldHoldAfterReverify(flags, nameChanged, j.moderation_approved_flags))
      .map((j) => j.id);
    // 상호 그대로 · 모든 게시 중 공고가 이미 승인된 걸린 말: 숨길 공고도, 관리자에게 알릴 것도 없다.
    if (!nameChanged && !openError && holdIds.length === 0) return { ok: true, pending: false };
    let held: { id: string }[] = [];
    if (holdIds.length > 0) {
      const { data, error: holdError } = await admin()
        .from("jobs")
        .update({ is_active: false, hidden_reason: PENDING_REVIEW, moderation_flags: flags })
        .in("id", holdIds)
        .eq("owner_user_id", userId)
        .eq("external_source", EMPLOYER_SOURCE)
        .eq("is_active", true)
        .is("hidden_reason", null)
        .select("id");
      if (holdError) console.error("[employer] 다시 확인 뒤 공고 확인 대기 돌리기 실패", holdError);
      held = (data ?? []) as { id: string }[];
    }
    notifyOpsAfterResponse(
      `employer-reverify:${business.id}:${moderationFlagsDigest(flags)}`,
      `[바로취업] 사장님 상호 · 대표자 확인 대기: "${name.slice(0, 30)}" (${flags.slice(0, 3).join(", ")}) — 게시 중 공고 ${held.length}건을 확인 대기로 돌렸어요. 관리자 › 사장님 공고에서 확인해 주세요.`,
      24 * 30,
    );
    return { ok: true, pending: true };
  }
  // 올려 둔 공고의 상호도 맞춘다(구직자 화면 · 바로 지원 동의 문구의 "받는 곳")
  if (name !== business.businessName) {
    const { error: jobsError } = await admin()
      .from("jobs")
      .update({ company_name: name })
      .eq("owner_user_id", userId)
      .eq("external_source", EMPLOYER_SOURCE);
    if (jobsError) console.error("[employer] 공고 상호 맞추기 실패", jobsError);
  }
  return { ok: true, pending: false };
}
