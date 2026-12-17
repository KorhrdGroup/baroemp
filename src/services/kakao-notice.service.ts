import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendTemplateAlimtalk } from "@/lib/alimtalk";
import { buildApplyProgress, buildJobDeadline, buildPointExpiry, isMobilePhone, type AlimtalkTemplateMessage } from "@/lib/alimtalk/templates";
import { normalizePhone } from "@/lib/utils/phone";
import { DAY_MS } from "@/lib/utils/kst-time";
import {
  canRequestDeadlineNotice,
  deadlineDaysLeft,
  DEADLINE_DAYS_BEFORE,
  EXPIRY_DAYS_BEFORE,
  MAX_ATTEMPTS,
  PROGRESS_DAYS_AFTER,
  summarizeExpiring,
  type ExpiringRow,
  type ExpirySummary,
  type JobNoticeKind,
} from "@/lib/notices/kakao-notice-rules";

/*
  승인된 알림톡 세 가지(12-17, DB 0131). 크론 send-kakao-notices 가 하루 한 번 부른다.
  - 공고 마감 알림(UP_0022) · 지원 현황 확인(UP_0032): 공고 상세에서 회원이 직접 신청한 것만, 신청 1건에 1번(카카오 승인 조건).
  - 교육포인트 소멸 예정(UP_0017): 30일 안에 1,000P 이상 사라질 회원에게 30일에 한 번.
  받는 번호는 문자로 인증한 번호(point_phones)만 — 내 정보의 번호는 인증 없이 바꿀 수 있어 남에게 갈 수 있다.
  보내기 "전에" 보낸 시각을 찍고, 확실히 실패했을 때만 되돌린다(두 번 가지 않게).
*/
type Db = NonNullable<ReturnType<typeof createAdminSupabaseClient>>;

/** 한 회원이 걸어 둘 수 있는 신청 수. 하루 몇 건으로 막지 않는다(같은 날 마감이 몰리면 못 받는 공고가 생긴다, Opus 리뷰) */
const MAX_PENDING = 20;
const PAGE = 1000;

export interface JobNoticeState {
  /** 받을 번호 끝 4자리. 인증한 번호가 없으면 null(스위치 대신 인증 안내) */
  phoneTail: string | null;
  deadline: "on" | "sent" | "off" | null;
  progress: "on" | "sent" | "off";
}

async function verifiedMobiles(db: Db, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < userIds.length; i += 100) {
    const { data, error } = await db.from("point_phones").select("user_id, phone").in("user_id", userIds.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { user_id: string; phone: string | null }[]) {
      const phone = normalizePhone(r.phone);
      if (phone && isMobilePhone(phone)) out.set(r.user_id, phone);
    }
  }
  return out;
}

/** 더는 보내지 않는 신청: 여러 번 실패했거나, 지원 현황을 묻기엔 한 달이 지난 것 */
function givenUp(kind: JobNoticeKind, r: { attempts: number; requested_at: string }): boolean {
  return r.attempts >= MAX_ATTEMPTS || (kind === "progress" && Date.parse(r.requested_at) < Date.now() - 30 * DAY_MS);
}

/** 공고 상세에 그릴 신청 상태. 읽지 못하면(표가 아직 없음 등) null → 스위치를 그리지 않는다. */
export async function getJobNoticeState(userId: string, jobId: string, applyDeadline: string | null | undefined): Promise<JobNoticeState | null> {
  try {
    const db = createAdminSupabaseClient();
    if (!db) return null;
    const [phones, rows] = await Promise.all([
      verifiedMobiles(db, [userId]),
      db.from("job_notice_requests").select("kind, sent_at, attempts, requested_at").eq("user_id", userId).eq("job_id", jobId),
    ]);
    if (rows.error) return null;
    const of = (kind: JobNoticeKind) => {
      const r = ((rows.data ?? []) as { kind: string; sent_at: string | null; attempts: number; requested_at: string }[]).find((x) => x.kind === kind);
      if (!r) return "off";
      if (r.sent_at) return "sent";
      return givenUp(kind, r) ? "off" : "on";
    };
    const deadline = of("deadline");
    return {
      phoneTail: phones.get(userId)?.slice(-4) ?? null,
      // 이미 보냈거나 아직 받을 수 있을 때만(마감이 지난 공고에 "켜짐"이 남지 않게). 마감 당일은 아침에 나갈 수 있어 켜진 채 둔다
      deadline: deadline === "sent" || canRequestDeadlineNotice(applyDeadline) || (deadline === "on" && deadlineDaysLeft(applyDeadline) === 0) ? deadline : null,
      progress: of("progress"),
    };
  } catch (error) {
    console.error("[kakao-notice] 상태 읽기 실패", error);
    return null;
  }
}

export type SetJobNoticeResult = { ok: true } | { ok: false; error: string };

/** 신청 · 취소. 이미 보낸 신청은 그대로 둔다(1건에 1번). */
export async function setJobNotice(userId: string, jobId: string, kind: JobNoticeKind, on: boolean): Promise<SetJobNoticeResult> {
  const failed = { ok: false as const, error: "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요." };
  const db = createAdminSupabaseClient();
  if (!db) return failed;
  if (!on) {
    const { error } = await db.from("job_notice_requests").delete().eq("user_id", userId).eq("job_id", jobId).eq("kind", kind).is("sent_at", null);
    return error ? failed : { ok: true };
  }
  if (!(await verifiedMobiles(db, [userId])).has(userId)) return { ok: false, error: "휴대폰 인증을 먼저 해 주세요." };
  if (kind === "deadline") {
    const { data, error } = await db.from("jobs").select("apply_deadline, is_active").eq("id", jobId).maybeSingle();
    if (error) return failed;
    const job = data as { apply_deadline: string | null; is_active: boolean | null } | null;
    if (!job || job.is_active === false || !canRequestDeadlineNotice(job.apply_deadline)) return { ok: false, error: "마감이 가까워 알림을 보낼 수 없는 공고예요." };
  } else {
    const { data, error } = await db.from("job_applications").select("id").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
    if (error) return failed;
    if (!data) return { ok: false, error: "지원을 표시한 공고만 신청할 수 있어요." };
  }
  const { count, error: countError } = await db
    .from("job_notice_requests")
    .select("job_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("sent_at", null)
    // 못 보내고 지나간 옛 신청이 한도를 막지 않게 최근 한 달만 센다
    .gte("requested_at", new Date(Date.now() - 30 * DAY_MS).toISOString());
  if (countError) return failed;
  if ((count ?? 0) >= MAX_PENDING) return { ok: false, error: `알림은 한 번에 ${MAX_PENDING}개까지 신청할 수 있어요.` };
  // 보내지 못하고 포기한 옛 신청이 있으면 지우고 새로 받는다(보낸 신청은 남아 다시 신청되지 않는다)
  const old = await db.from("job_notice_requests").select("attempts, requested_at").eq("user_id", userId).eq("job_id", jobId).eq("kind", kind).is("sent_at", null).maybeSingle();
  if (old.error) return failed;
  if (old.data && givenUp(kind, old.data as { attempts: number; requested_at: string })) {
    const { error } = await db.from("job_notice_requests").delete().eq("user_id", userId).eq("job_id", jobId).eq("kind", kind).is("sent_at", null);
    if (error) return failed;
  }
  const { error } = await db
    .from("job_notice_requests")
    .upsert({ user_id: userId, job_id: jobId, kind }, { onConflict: "user_id,job_id,kind", ignoreDuplicates: true });
  return error ? failed : { ok: true };
}

export interface NoticeRunSummary {
  targets: number;
  sent: number;
  failed: number;
  /** 번호가 없거나 마감 · 취소 등으로 보낼 일이 없는 것 */
  skipped: number;
  /** 시간이 모자라 다음 날로 미룬 것 */
  postponed: number;
}

const emptySummary = (): NoticeRunSummary => ({ targets: 0, sent: 0, failed: 0, skipped: 0, postponed: 0 });

interface RequestRow {
  user_id: string;
  job_id: string;
  requested_at: string;
  attempts: number;
  jobs: {
    title: string;
    company_name: string | null;
    apply_deadline: string | null;
    is_active: boolean | null;
    hidden_reason: string | null;
    employer_business_id: string | null;
  } | null;
  profiles: { name: string | null } | null;
}

async function readPending(db: Db, kind: JobNoticeKind, filter: { requestedFrom?: string; requestedBefore?: string; deadlineFrom?: string; deadlineTo?: string }): Promise<RequestRow[]> {
  const out: RequestRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db
      .from("job_notice_requests")
      .select("user_id, job_id, requested_at, attempts, jobs!inner(title, company_name, apply_deadline, is_active, hidden_reason, employer_business_id), profiles!inner(name)")
      .eq("kind", kind)
      .is("sent_at", null)
      .lt("attempts", MAX_ATTEMPTS);
    if (filter.requestedFrom) q = q.gte("requested_at", filter.requestedFrom);
    if (filter.requestedBefore) q = q.lte("requested_at", filter.requestedBefore);
    if (filter.deadlineFrom) q = q.gte("jobs.apply_deadline", filter.deadlineFrom);
    if (filter.deadlineTo) q = q.lte("jobs.apply_deadline", filter.deadlineTo);
    const { data, error } = await q.order("requested_at").order("user_id").order("job_id").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as RequestRow[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** 보낸 시각을 먼저 찍고 보낸다. 찍지 못하면(다른 실행이 먼저 · 취소함) 보내지 않는다. */
async function claimAndSend(db: Db, kind: JobNoticeKind, row: RequestRow, phone: string, message: AlimtalkTemplateMessage): Promise<"sent" | "failed" | "skipped"> {
  const match = { user_id: row.user_id, job_id: row.job_id, kind };
  const { data: won, error } = await db
    .from("job_notice_requests")
    .update({ sent_at: new Date().toISOString(), attempts: row.attempts + 1 })
    .match(match)
    .is("sent_at", null)
    .select("job_id");
  if (error) throw new Error(error.message);
  if (!won || won.length === 0) return "skipped";
  const r = await sendTemplateAlimtalk({ phone, name: row.profiles?.name ?? "회원", message });
  // 알리고가 받았는지 모르는 경우는 보낸 것으로 둔다
  if (r.ok || r.uncertain) return "sent";
  console.error("[kakao-notice] 발송 실패", { kind, jobId: row.job_id, error: r.error });
  const { error: undoError } = await db.from("job_notice_requests").update({ sent_at: null }).match(match);
  if (undoError) console.error("[kakao-notice] 되돌리기 실패(다시 보내지 않는다)", { kind, jobId: row.job_id, error: undoError.message });
  return "failed";
}

async function runJobNotices(
  db: Db,
  kind: JobNoticeKind,
  rows: RequestRow[],
  build: (row: RequestRow) => AlimtalkTemplateMessage | null,
  opts: RunOptions,
): Promise<NoticeRunSummary> {
  const s = emptySummary();
  const phones = await verifiedMobiles(db, [...new Set(rows.map((r) => r.user_id))]);
  for (const row of rows) {
    const phone = phones.get(row.user_id);
    const message = phone ? build(row) : null;
    if (!phone || !message) {
      s.skipped += 1;
      continue;
    }
    if (Date.now() > opts.deadlineMs) {
      s.postponed += 1;
      continue;
    }
    s.targets += 1;
    if (opts.dryRun) continue;
    // 한 건이 잘못돼도 나머지 회원은 보낸다
    try {
      s[await claimAndSend(db, kind, row, phone, message)] += 1;
    } catch (e) {
      s.failed += 1;
      console.error("[kakao-notice] 처리 실패", { kind, jobId: row.job_id, error: (e as Error).message });
    }
  }
  return s;
}

interface RunOptions {
  dryRun: boolean;
  /** 이 시각이 지나면 새로 보내지 않는다(크론 시간 제한) */
  deadlineMs: number;
}

async function runDeadline(db: Db, now: Date, opts: RunOptions): Promise<NoticeRunSummary> {
  const rows = await readPending(db, "deadline", {
    // 한국 날짜로는 아래에서 다시 가른다. DB 에서는 하루씩 넉넉히 읽는다
    deadlineFrom: new Date(now.getTime() - DAY_MS).toISOString(),
    deadlineTo: new Date(now.getTime() + (DEADLINE_DAYS_BEFORE + 1) * DAY_MS).toISOString(),
  });
  // 신청한 뒤 그 사장님을 차단했으면 보내지 않는다(공고 알림과 같게)
  const blocked = new Set<string>();
  const users = [...new Set(rows.filter((r) => r.jobs?.employer_business_id).map((r) => r.user_id))];
  for (let i = 0; i < users.length; i += 50) {
    const { data, error } = await db.from("user_blocked_businesses").select("user_id, business_id").in("user_id", users.slice(i, i + 50)).limit(PAGE);
    if (error) throw new Error(error.message);
    for (const b of (data ?? []) as { user_id: string; business_id: string }[]) blocked.add(`${b.user_id}:${b.business_id}`);
  }
  // 마감이 가까운 것부터
  rows.sort((a, b) => Date.parse(a.jobs?.apply_deadline ?? "") - Date.parse(b.jobs?.apply_deadline ?? ""));
  return runJobNotices(
    db,
    "deadline",
    rows,
    (r) => {
      const left = deadlineDaysLeft(r.jobs?.apply_deadline, now);
      if (!r.jobs?.apply_deadline || left === null || left < 0 || left > DEADLINE_DAYS_BEFORE) return null;
      // closed_at 은 보지 않는다: 다시 열린 고용24 공고에 옛 값이 남아 있다(운영 273건, Opus 리뷰)
      if (r.jobs.is_active === false || r.jobs.hidden_reason) return null;
      if (r.jobs.employer_business_id && blocked.has(`${r.user_id}:${r.jobs.employer_business_id}`)) return null;
      return buildJobDeadline({
        name: r.profiles?.name ?? "",
        jobId: r.job_id,
        jobTitle: r.jobs.title,
        companyName: r.jobs.company_name ?? "",
        deadline: new Date(r.jobs.apply_deadline),
      });
    },
    opts,
  );
}

async function runProgress(db: Db, now: Date, opts: RunOptions): Promise<NoticeRunSummary> {
  const rows = await readPending(db, "progress", {
    // 한 달이 지난 지원은 이제 묻지 않는다
    requestedFrom: new Date(now.getTime() - 30 * DAY_MS).toISOString(),
    requestedBefore: new Date(now.getTime() - PROGRESS_DAYS_AFTER * DAY_MS).toISOString(),
  });
  // 지원 표시를 지웠거나 이미 취업 성공으로 바꾼 공고는 묻지 않는다
  const applied = new Map<string, { status: string; created_at: string }>();
  const users = [...new Set(rows.map((r) => r.user_id))];
  for (let i = 0; i < users.length; i += 50) {
    const { data, error } = await db
      .from("job_applications")
      // 지원일은 처음 표시한 날(created_at). reported_at 은 단계를 바꿀 때마다 바뀐다
      .select("user_id, job_id, status, created_at")
      .in("user_id", users.slice(i, i + 50))
      .order("created_at", { ascending: false })
      .limit(PAGE);
    if (error) throw new Error(error.message);
    for (const a of (data ?? []) as { user_id: string; job_id: string; status: string; created_at: string }[]) applied.set(`${a.user_id}:${a.job_id}`, a);
  }
  return runJobNotices(
    db,
    "progress",
    rows,
    (r) => {
      const a = applied.get(`${r.user_id}:${r.job_id}`);
      if (!a || a.status === "hired" || !r.jobs) return null;
      return buildApplyProgress({ name: r.profiles?.name ?? "", jobTitle: r.jobs.title, companyName: r.jobs.company_name ?? "", appliedAt: new Date(a.created_at) });
    },
    opts,
  );
}

async function runPointExpiry(db: Db, now: Date, opts: RunOptions): Promise<NoticeRunSummary> {
  const s = emptySummary();
  // 교육포인트를 꺼 두었으면 보내지 않는다(버튼이 여는 화면이 닫혀 있다)
  if (process.env.POINTS_HIDDEN === "1") return s;
  const until = new Date(now.getTime() + EXPIRY_DAYS_BEFORE * DAY_MS).toISOString();
  const readRows = async (users?: string[]): Promise<ExpiringRow[]> => {
    const out: ExpiringRow[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = db.from("point_ledger").select("user_id, remaining, expires_at").gt("remaining", 0);
      q = users ? q.in("user_id", users) : q.gt("expires_at", now.toISOString()).lte("expires_at", until);
      const { data, error } = await q.order("id").range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      out.push(...((data ?? []) as ExpiringRow[]));
      if ((data ?? []).length < PAGE) return out;
    }
  };
  // 곧 사라질 포인트가 있는 회원만 추린 뒤, 그 회원들의 남은 포인트를 모두 읽어 잔액까지 센다
  const users = summarizeExpiring(await readRows(), now).map((x) => x.userId);
  const cutoff = new Date(now.getTime() - EXPIRY_DAYS_BEFORE * DAY_MS).toISOString();
  for (let i = 0; i < users.length; i += 50) {
    const part = users.slice(i, i + 50);
    const [rows, phones, profiles, notices] = await Promise.all([
      readRows(part),
      verifiedMobiles(db, part),
      db.from("profiles").select("id, name").in("id", part),
      db.from("point_expiry_notices").select("user_id, last_sent_at").in("user_id", part),
    ]);
    if (profiles.error || notices.error) throw new Error((profiles.error ?? notices.error)!.message);
    const names = new Map(((profiles.data ?? []) as { id: string; name: string | null }[]).map((p) => [p.id, p.name ?? ""]));
    const recent = new Set(
      ((notices.data ?? []) as { user_id: string; last_sent_at: string | null }[]).filter((n) => n.last_sent_at && n.last_sent_at >= cutoff).map((n) => n.user_id),
    );
    for (const x of summarizeExpiring(rows, now)) {
      const phone = phones.get(x.userId);
      if (!phone || recent.has(x.userId)) {
        s.skipped += 1;
        continue;
      }
      if (Date.now() > opts.deadlineMs) {
        s.postponed += 1;
        continue;
      }
      s.targets += 1;
      if (opts.dryRun) continue;
      try {
        s[await sendExpiry(db, x, names.get(x.userId) ?? "", phone, cutoff)] += 1;
      } catch (e) {
        s.failed += 1;
        console.error("[kakao-notice] 소멸 안내 처리 실패", { error: (e as Error).message });
      }
    }
  }
  return s;
}

async function sendExpiry(db: Db, x: ExpirySummary, name: string, phone: string, cutoff: string): Promise<"sent" | "failed" | "skipped"> {
  const seed = await db.from("point_expiry_notices").upsert({ user_id: x.userId }, { onConflict: "user_id", ignoreDuplicates: true });
  if (seed.error) throw new Error(seed.error.message);
  const { data: won, error } = await db
    .from("point_expiry_notices")
    .update({ last_sent_at: new Date().toISOString() })
    .eq("user_id", x.userId)
    .or(`last_sent_at.is.null,last_sent_at.lt.${cutoff}`)
    .select("user_id");
  if (error) throw new Error(error.message);
  if (!won || won.length === 0) return "skipped";
  const r = await sendTemplateAlimtalk({ phone, name: name || "회원", message: buildPointExpiry({ name, ...x }) });
  if (r.ok || r.uncertain) return "sent";
  console.error("[kakao-notice] 소멸 안내 실패", { error: r.error });
  // 다음 날 다시 해 본다
  const { error: undoError } = await db.from("point_expiry_notices").update({ last_sent_at: null }).eq("user_id", x.userId);
  if (undoError) console.error("[kakao-notice] 소멸 안내 되돌리기 실패", { error: undoError.message });
  return "failed";
}

/** 크론. 하나가 실패해도 나머지는 보낸다. */
export async function runKakaoNotices(input: { dryRun?: boolean; budgetMs: number; now?: Date }) {
  const db = createAdminSupabaseClient();
  if (!db) throw new Error("DB 연결이 없습니다.");
  const now = input.now ?? new Date();
  const opts: RunOptions = { dryRun: Boolean(input.dryRun), deadlineMs: Date.now() + input.budgetMs };
  const errors: string[] = [];
  const guard = async (label: string, run: () => Promise<NoticeRunSummary>) => {
    try {
      return await run();
    } catch (e) {
      errors.push(`${label}: ${(e as Error).message}`);
      return emptySummary();
    }
  };
  const deadline = await guard("deadline", () => runDeadline(db, now, opts));
  const progress = await guard("progress", () => runProgress(db, now, opts));
  const pointExpiry = await guard("pointExpiry", () => runPointExpiry(db, now, opts));
  return { deadline, progress, pointExpiry, errors };
}
