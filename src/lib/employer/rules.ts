import { EMPLOYER_SOURCE, NOTIFY_THROTTLE_MINUTES, REPORT_HIDE_THRESHOLD, SNAPSHOT_KEEP_DAYS } from "./constants";
import { isCoveredByApproval, moderateJobPost } from "./moderation";

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function shouldNotifyEmployer(lastNotifiedAt: string | null, now: Date): boolean {
  if (!lastNotifiedAt) return true;
  return now.getTime() - Date.parse(lastNotifiedAt) >= NOTIFY_THROTTLE_MINUTES * 60_000;
}

export function shouldAutoHide(reportCount: number): boolean {
  return reportCount >= REPORT_HIDE_THRESHOLD;
}

export function snapshotPurgeAfter(applyDeadline: string | null, now: Date): string {
  const base = applyDeadline ? Date.parse(applyDeadline) : now.getTime();
  return new Date(base + SNAPSHOT_KEEP_DAYS * DAY_MS).toISOString();
}

/** 한국 날짜 오늘 0시(UTC). 마감일(UTC 자정 저장)과 견주면 마감일 당일 하루 종일 지원할 수 있다. */
function startOfTodayKst(now: Date): number {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  return Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
}

/**
 * 마감일이 아직 안 지난(마감일 없음 또는 오늘(KST) 이후) 사장님 공고만 고르는 PostgREST or 필터.
 * canApply 와 같은 기준(마감일 당일은 게시 중).
 */
export function openDeadlineOrFilter(now: Date): string {
  return `apply_deadline.is.null,apply_deadline.gte.${new Date(startOfTodayKst(now)).toISOString()}`;
}

/**
 * 관리자가 확인 대기 공고를 승인할 때 공고에 함께 쓸 값: 걸린 말을 승인된 말로 옮기고, 공고 상호를 지금 사업자 상호로 맞춘다
 * (사업자 다시 확인으로 바꾼 상호가 확인 대기에 걸려 공고에는 아직 옛 상호가 남아 있을 수 있어서).
 */
export function pendingApprovalPatch(
  job: { moderationFlags: readonly string[] | null; moderationApprovedFlags: readonly string[] | null },
  currentBusinessName: string | null | undefined,
): { moderation_approved_flags: string[]; moderation_flags: null; company_name?: string } {
  const name = currentBusinessName?.trim();
  return {
    moderation_approved_flags: [...new Set([...(job.moderationApprovedFlags ?? []), ...(job.moderationFlags ?? [])])],
    moderation_flags: null,
    ...(name ? { company_name: name } : {}),
  };
}

/**
 * 승인하며 공고 상호를 새 상호로 바꿀 때, 새 상호에 걸린 말 중 이 공고의 확인 대기 사유(moderation_flags)에 없는 것.
 * 다른 사유로 이미 확인 대기였던 공고는 사업자 다시 확인 때 건드리지 않으므로(사유가 그대로) 새 상호의 걸린 말이 관리자 목록에
 * 안 보인 채 승인으로 들어갈 수 있다. 이것이 비어 있지 않으면 승인하지 않고 사유에 더해 관리자가 다시 보게 한다.
 * 옛 상호로 승인된 말(moderation_approved_flags)은 보지 않는다 — 상호가 바뀌었으므로 같은 걸린 말이라도 다시 본다.
 */
export function unreviewedBusinessNameFlags(
  job: { companyName: string | null | undefined; moderationFlags: readonly string[] | null },
  currentBusinessName: string | null | undefined,
): string[] {
  const name = newBusinessNameFor(job.companyName ?? "", currentBusinessName);
  if (!name) return [];
  const seen = new Set(job.moderationFlags ?? []);
  return moderateJobPost({ businessName: name }).flags.filter((f) => !seen.has(f));
}

/**
 * 사업자 다시 확인 뒤 이 공고를 확인 대기로 돌릴지. 상호가 그대로이고 걸린 말이 이 공고에서 이미 승인된 것 안이면 돌리지 않는다
 * (대표자만 고쳤는데 승인받은 상호 때문에 공고가 또 숨겨지지 않게). 상호가 바뀌었으면 걸린 말이 같아도 다시 본다.
 */
export function shouldHoldAfterReverify(
  flags: readonly string[],
  nameChanged: boolean,
  jobApprovedFlags: readonly string[] | null | undefined,
): boolean {
  if (flags.length === 0) return false;
  return nameChanged || !isCoveredByApproval(flags, jobApprovedFlags);
}

/**
 * 수정 저장 때 승인을 이어 쓸지. 걸린 말이 모두 승인된 것 안이고, 걸린 칸의 글이 승인 때와 그대로일 때만 이어 쓴다.
 * 걸린 칸을 고쳤으면(금액만 바꾸기 · 같은 칸에 문장 덧붙이기 등) 걸린 말 글자가 같아도 다시 확인 대기로 보낸다.
 * before/after 에 없는 칸(상호 · 대표자)은 바뀌지 않은 것으로 본다 — 상호는 사업자 다시 확인에서 따로 본다.
 */
export function approvalStillCovers(
  flags: readonly string[],
  approved: readonly string[] | null | undefined,
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): boolean {
  if (!isCoveredByApproval(flags, approved)) return false;
  const norm = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  return flags.every((f) => {
    const field = f.split(":")[1] ?? "";
    if (!(field in before) || !(field in after)) return true;
    return norm(before[field]) === norm(after[field]);
  });
}

/**
 * 공고 수정 저장 뒤 확인 대기로 둘지. 걸린 말이 없으면 게시. 이미 확인 대기였던 글은 걸린 말이 남아 있는 한 그대로 확인 대기
 * (옛 승인 목록으로 풀리면 안 된다 — 승인받지 않은 글이 DB 에 있을 수 있음). 게시 중이던 글은 approvalStillCovers 로 판단.
 */
export function editNeedsReview(args: {
  flags: readonly string[];
  approved: readonly string[] | null | undefined;
  wasPending: boolean;
  before: Readonly<Record<string, unknown>>;
  after: Readonly<Record<string, unknown>>;
}): boolean {
  if (args.flags.length === 0) return false;
  if (args.wasPending) return true;
  return !approvalStillCovers(args.flags, args.approved, args.before, args.after);
}

/** 관리자 목록의 "새 상호" — 지금 사업자 상호가 공고 상호와 다를 때만. */
export function newBusinessNameFor(jobCompanyName: string, currentBusinessName: string | null | undefined): string | null {
  const name = currentBusinessName?.trim();
  return name && name !== jobCompanyName.trim() ? name : null;
}

export function canApply(
  job: { isActive: boolean; hiddenReason?: string | null; applyDeadline?: string | null; externalSource?: string | null },
  now: Date,
): boolean {
  if (job.externalSource !== EMPLOYER_SOURCE) return false;
  if (!job.isActive || job.hiddenReason) return false;
  if (job.applyDeadline && Date.parse(job.applyDeadline) < startOfTodayKst(now)) return false;
  return true;
}

export type ApplicantStatus = "submitted" | "viewed" | "contacted" | "hired" | "rejected" | "cancelled";

/**
 * 사장님이 지원 상태를 바꿀 수 있는지(정책 5, 12/10).
 * - 합격 · 불합격은 한 번 정하면 못 바꾼다(지원자에게 결과가 알려지므로). 취소된 지원도 못 바꾼다.
 * - 연락함은 다시 눌러 열람으로 되돌릴 수 있다(연락함 → 열람만 허용).
 * - 같은 상태로는 바꾸지 않는다.
 */
export function canChangeApplicantStatus(current: string, next: string): boolean {
  if (current === next) return false;
  if (current === "hired" || current === "rejected" || current === "cancelled") return false;
  if (next === "viewed") return current === "contacted";
  return next === "contacted" || next === "hired" || next === "rejected";
}

/** 사장님 이용 규칙에 지금 판(EMPLOYER_RULES_VERSION)으로 동의했는지. 규칙이 바뀌면 다시 동의받는다. */
export function hasAgreedEmployerRules(
  business: { rulesAgreedAt?: string | null; rulesVersion?: string | null },
  currentVersion: string,
): boolean {
  return Boolean(business.rulesAgreedAt) && business.rulesVersion === currentVersion;
}
