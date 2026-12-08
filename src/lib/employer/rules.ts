import { EMPLOYER_SOURCE, NOTIFY_THROTTLE_MINUTES, REPORT_HIDE_THRESHOLD, SNAPSHOT_KEEP_DAYS } from "./constants";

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

export function canApply(
  job: { isActive: boolean; hiddenReason?: string | null; applyDeadline?: string | null; externalSource?: string | null },
  now: Date,
): boolean {
  if (job.externalSource !== EMPLOYER_SOURCE) return false;
  if (!job.isActive || job.hiddenReason) return false;
  if (job.applyDeadline && Date.parse(job.applyDeadline) < startOfTodayKst(now)) return false;
  return true;
}
