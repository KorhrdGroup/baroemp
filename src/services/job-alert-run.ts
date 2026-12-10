import { kstDate } from "@/lib/utils/kst-time";
import { fetchAllPages } from "@/lib/data/postgrest-paging";

/*
  공고 알림 하루 발송의 뼈대(12/9 점검 1차 수정). DB · 알리고는 job-alert.service 가 넣어 주고, 여기는 순서 · 판단만 한다
  — server-only 가 없어 가짜 저장소로 단위 테스트한다(job-alert-run.test.ts).

  예전 방식(끝에 기록을 한 번에 insert · 오류 무시)의 문제:
   - 중간에 끊기거나(300초 크론 제한) insert 가 실패하면 그날 보낸 기록이 통째로 사라지고, 다음 실행에서 같은 사람에게 또 보냈다.
   - 보낸 기록 · 설정을 한 번에 읽어 1,000건에서 잘리면 "이미 보낸 공고"를 몰라 같은 공고를 다시 보냈다.
  지금 방식:
   1) 보내기 전에 "발송 중(sending)" 한 줄을 먼저 남긴다(claim). 못 남기면 그 사람에게는 보내지 않는다.
   2) 보낸 뒤 그 줄을 결과(sent · failed · unknown)로 바꾼다. 못 바꾸면 운영 알림 뒤 멈춘다 — 줄은 "발송 중"으로 남아 중복을 막는다.
   3) 오늘(한국 날짜) sent · sending · unknown 줄이 있는 회원은 건너뛴다 → 다시 돌려도(끊긴 뒤 이어서) 하루 1건을 지킨다.
   4) 시간 예산(기본 240초)이 다 되면 새 회원을 시작하지 않고 멈춘다. 남은 회원은 다시 돌리면 이어서 보낸다.
   5) 같은 날 두 실행이 겹치지 않게 실행 잠금(job_alert_run_locks, 0117)을 잡는다(acquireJobAlertRunLock).
      겹치면 둘 다 같은 회원 · 공고를 골라 두 번 보내고, 늦은 쪽 결과 기록이 sent 유니크에 걸려 멈췄다(12/9 리뷰).
   6) 그래도 결과 기록이 sent 유니크(같은 회원 · 같은 공고)에 걸리면 멈추지 않고 그 줄을 skipped(중복)로 바꾸고 계속한다.
   7) 알리고 "접수 여부 모름"이 연달아 3번이면 멈춘다(알리고 · 중계기가 이상한데 계속 보내면 모름 줄만 쌓인다).
*/

/** 이 상태의 줄이 있으면 "그 공고는 보냈을 수 있다"로 본다(다시 보내지 않음). */
export const JOB_ALERT_DELIVERED_STATUSES = ["sent", "sending", "unknown"] as const;

export interface JobAlertTarget {
  userId: string;
  region: string;
  regionSigungu: string | null;
  /** toJobCategoryPatterns 를 거친 직종 코드 앞자리(비면 전 직종) */
  categoryPatterns: string[];
  lastSentAt: string | null;
}

export interface JobAlertJob {
  id: string;
  title: string;
  company_name: string;
  region: string;
  region_sigungu: string | null;
  job_category: string | null;
  apply_deadline: string | null;
  created_at: string;
  /** 사장님 직접 공고면 올린 사업자(0114). 회원이 차단한 사업자의 공고는 보내지 않는다(0120). */
  employer_business_id?: string | null;
}

export interface JobAlertSendOutcome {
  channel: string;
  templateCode: string;
  ok: boolean;
  error?: string;
  /** 시간 초과처럼 알리고가 받았는지 모르는 경우 */
  uncertain?: boolean;
}

export interface JobAlertLogInput {
  user_id: string;
  job_id?: string | null;
  channel: string;
  status: string;
  reason?: string | null;
  template_code?: string | null;
  payload?: Record<string, unknown> | null;
}

export interface JobAlertRunDeps {
  targets: JobAlertTarget[];
  profiles: Map<string, { name: string | null; phone: string | null }>;
  /** 회원별로 이미 보냈(을 수 있)는 공고 id */
  deliveredJobsByUser: Map<string, Set<string>>;
  /** 오늘(한국 날짜) 이미 보냈거나 보내던 회원 */
  handledToday: Set<string>;
  /** 회원별로 "이 사장님 공고 안 보기"로 차단한 사업자 id(user_blocked_businesses). 없으면 거르지 않는다. */
  blockedBusinessesByUser?: Map<string, Set<string>>;
  today: string;
  normalizePhone(raw: string | null | undefined): string | null;
  jobsFor(region: string): Promise<JobAlertJob[]>;
  buildPayload(job: JobAlertJob, memberName: string): Record<string, unknown>;
  send(phone: string, payload: Record<string, unknown>): Promise<JobAlertSendOutcome>;
  /** status 'sending' 줄을 넣고 id 를 돌려준다 */
  claim(row: JobAlertLogInput): Promise<{ id: string } | { error: string }>;
  /** 실패하면 error 와 Postgres 오류 코드(code — 23505 면 유니크 위반) */
  finish(id: string, patch: Partial<JobAlertLogInput>): Promise<{ error?: string; code?: string }>;
  logSkip(row: JobAlertLogInput): Promise<{ error?: string }>;
  markSent(userId: string): Promise<{ error?: string }>;
  notifyOps(key: string, message: string): Promise<void>;
  now(): number;
}

export interface JobAlertRunSummary {
  candidates: number;
  sent: number;
  skipped: number;
  failed: number;
  /** 다른 실행이 같은 회원에게 같은 공고를 먼저 보냈던 것(결과 기록이 sent 유니크에 걸림 → skipped 중복으로 남김) */
  duplicates: number;
  /** 오늘 이미 보낸 회원(다시 돌렸을 때) */
  alreadyDone: number;
  /** 기록(DB) 쓰기 실패 수 */
  logErrors: number;
  /** 시간 예산이 다 되어 멈췄으면 true. remaining 명이 남았다 */
  stoppedEarly: boolean;
  remaining: number;
  /** 기록 실패로 발송을 멈췄으면 이유 */
  aborted?: string;
  /** 다른 실행이 돌고 있어 이번 실행은 아무것도 하지 않았으면 이유 */
  lockSkipped?: string;
  channel: string;
}

/** 연달아 claim(발송 전 기록)이 이만큼 실패하면 DB 가 이상한 것으로 보고 멈춘다. */
const MAX_CLAIM_FAILURES = 3;
/** 연달아 알리고 "접수 여부 모름"이 이만큼 나오면 알리고 · 중계기가 이상한 것으로 보고 멈춘다. */
const MAX_UNCERTAIN_IN_ROW = 3;

/** job_alert_logs_user_job_sent_uq (user_id, job_id) where status='sent' 에 걸렸을 때의 Postgres 오류 코드 */
const UNIQUE_VIOLATION = "23505";
export const JOB_ALERT_DUPLICATE_REASON = "duplicate: 같은 공고를 다른 실행이 먼저 보냄";

export function matchesCategory(job: Pick<JobAlertJob, "job_category">, patterns: string[]): boolean {
  if (patterns.length === 0) return true;
  const code = job.job_category ?? "";
  return patterns.some((p) => code.startsWith(p));
}

/** 시군구가 맞는 공고를 먼저, 없으면 같은 시도 안 최신 공고. */
export function pickJob(pool: JobAlertJob[], sigungu: string | null): JobAlertJob | undefined {
  return (sigungu ? pool.find((j) => j.region_sigungu === sigungu) : undefined) ?? pool[0];
}

/**
 * 보낸 기록 줄로 회원별 보낸 공고 · 오늘 이미 처리한 회원을 만든다.
 * status 가 sent · sending · unknown 인 줄만 센다(실패 · 건너뜀은 다시 보낼 수 있다).
 */
export function indexDeliveredLogs(
  logs: { user_id: string; job_id: string | null; status: string; created_at: string }[],
  today: string,
): { deliveredJobsByUser: Map<string, Set<string>>; handledToday: Set<string> } {
  const deliveredJobsByUser = new Map<string, Set<string>>();
  const handledToday = new Set<string>();
  const delivered = new Set<string>(JOB_ALERT_DELIVERED_STATUSES);
  for (const l of logs) {
    if (!delivered.has(l.status)) continue;
    const userId = String(l.user_id);
    if (l.job_id) {
      const set = deliveredJobsByUser.get(userId) ?? new Set<string>();
      set.add(String(l.job_id));
      deliveredJobsByUser.set(userId, set);
    }
    if (kstDate(l.created_at) === today) handledToday.add(userId);
  }
  return { deliveredJobsByUser, handledToday };
}

/**
 * 설정 · 기록 줄을 끝까지 읽는다(lib/data/postgrest-paging 의 fetchAllPages). 오류면 던진다.
 * 상한(20만 줄)에 닿아도 던진다 — 일부만 읽고 보내면 "이미 보낸 공고"를 몰라 중복 발송이 생긴다.
 * fetchPage 는 같은 정렬(order)로 from~to 를 읽어야 한다.
 */
export function readAllJobAlertRows<T>(
  context: string,
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  maxRows = 200_000,
): Promise<T[]> {
  return fetchAllPages(context, fetchPage, { maxRows, onTruncated: "throw" });
}

export async function runJobAlertLoop(
  deps: JobAlertRunDeps,
  options: { dryRun?: boolean; deadline?: number } = {},
): Promise<JobAlertRunSummary> {
  const summary: JobAlertRunSummary = {
    candidates: deps.targets.length,
    sent: 0,
    skipped: 0,
    failed: 0,
    duplicates: 0,
    alreadyDone: 0,
    logErrors: 0,
    stoppedEarly: false,
    remaining: 0,
    channel: "-",
  };
  let claimFailures = 0;
  let uncertainInRow = 0;

  const skip = async (userId: string, reason: string, status = "skipped") => {
    if (status === "failed") summary.failed += 1;
    else summary.skipped += 1;
    if (options.dryRun) return;
    const { error } = await deps.logSkip({ user_id: userId, channel: "-", status, reason });
    if (error) summary.logErrors += 1;
  };

  for (let i = 0; i < deps.targets.length; i++) {
    const t = deps.targets[i];
    if (options.deadline !== undefined && deps.now() >= options.deadline) {
      summary.stoppedEarly = true;
      summary.remaining = deps.targets.length - i;
      break;
    }
    // 하루 1건: 오늘 이미 보냈(거나 보내던) 회원은 건너뛴다. 끊긴 뒤 다시 돌려도 두 번 가지 않는다.
    if (deps.handledToday.has(t.userId) || (t.lastSentAt && kstDate(t.lastSentAt) === deps.today)) {
      summary.alreadyDone += 1;
      continue;
    }

    const profile = deps.profiles.get(t.userId);
    const phone = deps.normalizePhone(profile?.phone);
    if (!phone) {
      await skip(t.userId, "연락처 없음");
      continue;
    }

    let jobs: JobAlertJob[];
    try {
      jobs = await deps.jobsFor(t.region);
    } catch {
      await skip(t.userId, "공고 조회 실패", "failed");
      continue;
    }
    const alreadySent = deps.deliveredJobsByUser.get(t.userId) ?? new Set<string>();
    const blocked = deps.blockedBusinessesByUser?.get(t.userId);
    const pool = jobs.filter(
      (j) =>
        !alreadySent.has(j.id) &&
        matchesCategory(j, t.categoryPatterns) &&
        !(blocked && j.employer_business_id && blocked.has(j.employer_business_id)),
    );
    const pick = pickJob(pool, t.regionSigungu);
    if (!pick) {
      await skip(t.userId, "조건에 맞는 신규 공고 없음");
      continue;
    }
    if (options.dryRun) {
      summary.sent += 1;
      continue;
    }

    const payload = deps.buildPayload(pick, String(profile?.name || "회원"));
    // 1) 보내기 전에 기록부터. 못 남기면 보내지 않는다(남기지 못한 발송은 다음 실행에서 또 나간다).
    const claimed = await deps.claim({
      user_id: t.userId,
      job_id: pick.id,
      channel: "-",
      status: "sending",
      reason: null,
      payload: { ...payload, phone, date: deps.today },
    });
    if ("error" in claimed) {
      summary.failed += 1;
      summary.logErrors += 1;
      claimFailures += 1;
      if (claimFailures >= MAX_CLAIM_FAILURES) {
        summary.aborted = `발송 기록을 남기지 못해 멈춤(${claimed.error})`;
        summary.remaining = deps.targets.length - i - 1;
        break;
      }
      continue;
    }
    claimFailures = 0;

    // 2) 보내기
    const result = await deps.send(phone, payload);
    summary.channel = result.channel;
    const status = result.ok ? "sent" : result.uncertain ? "unknown" : "failed";

    // 3) 결과 기록. 못 바꾸면 줄은 "발송 중"으로 남아 중복은 막히지만, DB 가 이상하니 더 보내지 않고 멈춘다.
    let finished = await deps.finish(claimed.id, {
      channel: result.channel,
      status,
      reason: result.error ?? null,
      template_code: result.templateCode,
    });
    let duplicate = false;
    if (finished.error && status === "sent" && finished.code === UNIQUE_VIOLATION) {
      // 같은 회원 · 같은 공고의 sent 줄이 이미 있다(다른 실행이 먼저 보냄). 멈추지 않고 이 줄을 "중복 건너뜀"으로 남긴다.
      duplicate = true;
      finished = await deps.finish(claimed.id, {
        channel: result.channel,
        status: "skipped",
        reason: JOB_ALERT_DUPLICATE_REASON,
        template_code: result.templateCode,
      });
    }
    if (duplicate) summary.duplicates += 1;
    else if (result.ok) summary.sent += 1;
    else summary.failed += 1;
    if (finished.error) {
      summary.logErrors += 1;
      summary.aborted = `발송 결과를 기록하지 못해 멈춤(${finished.error})`;
      summary.remaining = deps.targets.length - i - 1;
      break;
    }
    if (result.ok && !duplicate) {
      const marked = await deps.markSent(t.userId);
      if (marked.error) summary.logErrors += 1;
    }

    // 4) 알리고 "접수 여부 모름"이 연달아 나오면 멈춘다(claim 실패와 같은 방식 — 운영 알림 뒤 남은 회원은 다시 돌리면 이어서).
    uncertainInRow = !result.ok && result.uncertain ? uncertainInRow + 1 : 0;
    if (uncertainInRow >= MAX_UNCERTAIN_IN_ROW) {
      summary.aborted = `알리고 접수 여부 모름이 연달아 ${MAX_UNCERTAIN_IN_ROW}번이라 멈춤(${result.error ?? "응답 없음"})`;
      summary.remaining = deps.targets.length - i - 1;
      break;
    }
  }

  if (!options.dryRun) {
    if (summary.aborted) {
      await deps.notifyOps("job-alert-aborted", `공고 알림 발송을 멈췄습니다: ${summary.aborted} · 보냄 ${summary.sent} · 남은 ${summary.remaining}명`);
    } else if (summary.stoppedEarly) {
      await deps.notifyOps(
        "job-alert-timeout",
        `공고 알림이 시간 안에 다 못 보냈습니다. 보냄 ${summary.sent} · 남은 ${summary.remaining}명 — 크론을 다시 부르면 이어서 보냅니다.`,
      );
    } else if (summary.logErrors > 0) {
      await deps.notifyOps("job-alert-log-errors", `공고 알림 기록 실패 ${summary.logErrors}건(보냄 ${summary.sent}).`);
    }
    if (summary.duplicates > 0) {
      await deps.notifyOps(
        "job-alert-duplicates",
        `공고 알림이 같은 회원에게 같은 공고로 두 번 나갔을 수 있습니다 ${summary.duplicates}건(실행이 겹침). 기록은 skipped(중복)로 남겼습니다.`,
      );
    }
  }
  return summary;
}

/* ---------------------------------------------------------------- */
/* 실행 잠금(job_alert_run_locks, 0117)                               */
/* ---------------------------------------------------------------- */

/** 이보다 오래된 잠금은 죽은 실행(크론 300초 제한)의 것으로 보고 가져온다. */
export const JOB_ALERT_LOCK_STALE_MS = 10 * 60_000;

/** 잠금 표 쓰기 결과. error.code 는 Postgres · PostgREST 오류 코드. */
type LockWriteResult = { error: { code?: string; message: string } | null };

export interface JobAlertLockStore {
  /** (kst_date, run_id, started_at=now) 한 줄 넣기. 이미 있으면 23505 */
  insert(kstDate: string, runId: string, startedAtIso: string): Promise<LockWriteResult>;
  /** 그 날짜 잠금의 시작 시각 */
  read(kstDate: string): Promise<{ startedAt: string | null; error: { code?: string; message: string } | null }>;
  /**
   * 죽은 실행의 잠금 가져오기: started_at < staleBeforeIso 인 줄만 바꾼다(조건부 update).
   * 두 실행이 동시에 가져오려 해도 Postgres 가 줄을 잠그고 조건을 다시 보므로 한쪽만 바뀐 줄 1개를 받는다.
   */
  takeOver(kstDate: string, runId: string, startedAtIso: string, staleBeforeIso: string): Promise<{ updated: number; error: { code?: string; message: string } | null }>;
  /** 내 잠금 풀기(run_id 가 내 것일 때만) */
  release(kstDate: string, runId: string): Promise<LockWriteResult>;
}

export type JobAlertLockResult =
  | { status: "acquired" }
  /** 마이그레이션(0117) 적용 전 — 잠금 없이 예전처럼 진행 */
  | { status: "no_table" }
  | { status: "busy"; startedAt: string | null };

/** 표가 없을 때: Postgres 42P01(undefined_table) · PostgREST PGRST205(스키마 캐시에 표 없음) */
export function isMissingTableError(error: { code?: string } | null | undefined): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/**
 * 오늘(한국 날짜) 실행 잠금을 잡는다.
 * - 처음이면 줄을 넣고 잡는다.
 * - 이미 있으면(23505): 10분 안에 시작한 실행이면 "다른 실행 중"(busy) — 이번 실행은 아무것도 하지 않는다.
 *   10분이 넘었으면 죽은 실행으로 보고 조건부 update 로 가져온다(동시에 가져오려는 다른 실행과는 한쪽만 이긴다).
 * - 표가 없으면 no_table(경고만 — 마이그레이션 적용 전에도 크론이 멈추지 않게).
 * - 그 밖의 오류는 던진다(잠금 상태를 모르고 보내면 중복 발송이 생길 수 있다).
 */
export async function acquireJobAlertRunLock(
  store: JobAlertLockStore,
  input: { kstDate: string; runId: string; now: number },
): Promise<JobAlertLockResult> {
  const startedAtIso = new Date(input.now).toISOString();
  const inserted = await store.insert(input.kstDate, input.runId, startedAtIso);
  if (!inserted.error) return { status: "acquired" };
  if (isMissingTableError(inserted.error)) return { status: "no_table" };
  if (inserted.error.code !== UNIQUE_VIOLATION) throw new Error(`공고 알림 실행 잠금을 잡지 못했습니다: ${inserted.error.message}`);

  const staleBeforeIso = new Date(input.now - JOB_ALERT_LOCK_STALE_MS).toISOString();
  const taken = await store.takeOver(input.kstDate, input.runId, startedAtIso, staleBeforeIso);
  if (taken.error) throw new Error(`공고 알림 실행 잠금을 확인하지 못했습니다: ${taken.error.message}`);
  if (taken.updated > 0) return { status: "acquired" };
  // 못 가져왔다 = 아직 10분이 안 된(살아 있는) 실행이 잡고 있다. 언제 시작했는지는 알림용으로만 읽는다.
  const current = await store.read(input.kstDate);
  if (!current.error && current.startedAt === null) {
    // 그 사이 앞 실행이 끝나 잠금을 풀었다 → 한 번만 다시 넣어 본다
    const retry = await store.insert(input.kstDate, input.runId, startedAtIso);
    if (!retry.error) return { status: "acquired" };
  }
  return { status: "busy", startedAt: current.error ? null : current.startedAt };
}
