import { DAY_MS, kstDate } from "@/lib/utils/kst-time";

/*
  알림톡 보낼 때를 정하는 규칙(순수 함수, 단위 테스트). 실제 발송은 services/kakao-notice.service.ts.
*/
export type JobNoticeKind = "deadline" | "progress";

export const JOB_NOTICE_KINDS: readonly JobNoticeKind[] = ["deadline", "progress"];

export function isJobNoticeKind(v: unknown): v is JobNoticeKind {
  return v === "deadline" || v === "progress";
}

/** 마감 며칠 전부터 보내는지 */
export const DEADLINE_DAYS_BEFORE = 3;
/** 신청하고 며칠 뒤에 지원 현황을 묻는지 */
export const PROGRESS_DAYS_AFTER = 7;
/** 포인트 소멸 며칠 전부터 · 얼마 이상이면 알리는지 */
export const EXPIRY_DAYS_BEFORE = 30;
export const EXPIRY_MIN_POINTS = 1000;
/**
 * 본문에 함께 적는 범위. 30일에 한 번만 보내므로, 다음 안내(최대 31일 뒤)가 오기 전에 사라질 몫까지 미리 적는다.
 * 전에는 보낼 때와 같은 30일만 적어, 하루 늦게 사라지는 포인트가 안내 없이 지나갔다(Opus 리뷰).
 */
export const EXPIRY_BODY_DAYS = 2 * EXPIRY_DAYS_BEFORE + 2;
/** 확실히 실패했을 때 다시 해 보는 횟수 */
export const MAX_ATTEMPTS = 3;

/** 한국 날짜로 마감까지 남은 날(오늘 마감 0, 지났으면 음수). 읽을 수 없으면 null */
export function deadlineDaysLeft(deadline: string | null | undefined, now: Date = new Date()): number | null {
  if (!deadline || Number.isNaN(Date.parse(deadline))) return null;
  return Math.round((Date.parse(kstDate(deadline)) - Date.parse(kstDate(now.toISOString()))) / DAY_MS);
}

/** 지금 신청하면 마감 전에 받을 수 있는지(다음 발송은 이르면 내일 아침이라 하루는 남아야 한다) */
export function canRequestDeadlineNotice(deadline: string | null | undefined, now: Date = new Date()): boolean {
  const left = deadlineDaysLeft(deadline, now);
  return left !== null && left >= 1;
}

export interface ExpiringRow {
  user_id: string;
  remaining: number;
  expires_at: string | null;
}

export interface ExpirySummary {
  userId: string;
  expiring: number;
  balance: number;
  firstAt: Date;
  lastAt: Date;
}

/** 남은 적립 줄들 → 30일 안에 1,000P 이상 사라질 회원과, 본문에 적을 합계 · 날짜(62일 안). 적은 양(출석 몇 번)은 알리지 않는다. */
export function summarizeExpiring(rows: readonly ExpiringRow[], now: Date = new Date()): ExpirySummary[] {
  const soon = now.getTime() + EXPIRY_DAYS_BEFORE * DAY_MS;
  const until = now.getTime() + EXPIRY_BODY_DAYS * DAY_MS;
  const byUser = new Map<string, { soon: number; expiring: number; balance: number; first: number; last: number }>();
  for (const r of rows) {
    const at = r.expires_at ? Date.parse(r.expires_at) : Number.POSITIVE_INFINITY;
    if (r.remaining <= 0 || at <= now.getTime()) continue;
    const s = byUser.get(r.user_id) ?? { soon: 0, expiring: 0, balance: 0, first: Number.POSITIVE_INFINITY, last: 0 };
    s.balance += r.remaining;
    if (at <= soon) s.soon += r.remaining;
    if (at <= until) {
      s.expiring += r.remaining;
      s.first = Math.min(s.first, at);
      s.last = Math.max(s.last, at);
    }
    byUser.set(r.user_id, s);
  }
  return [...byUser]
    .filter(([, s]) => s.soon >= EXPIRY_MIN_POINTS)
    .map(([userId, s]) => ({ userId, expiring: s.expiring, balance: s.balance, firstAt: new Date(s.first), lastAt: new Date(s.last) }));
}
