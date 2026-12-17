import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  DEACTIVATE_NOTE_PREFIX,
  classifySyncFailure,
  isDeactivateCappedNote,
  shortenSyncError,
  syncSourceLabel,
} from "@/lib/sync/sync-failure";

/*
  어드민 대시보드 "데이터 동기화" 카드.
  공고(고용24 · 사회복지시설)와 지원금(정부24) 동기화가 언제 마지막으로 제대로 돌았는지, 마지막 실패는 왜였는지 보여 주고
  기준(공고 2일 · 지원금 14일)을 넘으면 빨갛게 표시한다.
  실패가 job_sync_runs 표에만 남아 열흘 넘게 아무도 몰랐던 일(12월 첫 주)이 다시 없게 하려는 것.
*/

/** 공고 출처. 고용24 는 매일 03:00, 사회복지시설은 04:30 크론(vercel.json). */
export const JOB_SYNC_SOURCES = ["work24", "ssis_welfare"] as const;
export const JOB_STALE_DAYS = 2;
export const SUPPORT_STALE_DAYS = 14;
/** 이보다 오래 "running" 인 실행은 크론 시간 제한(300초)에 잘려 기록을 못 마친 것으로 본다. */
const STUCK_RUNNING_MS = 30 * 60 * 1000;

/** 지원금은 매주 화 · 금 02:00 크론(sync-support)이 나눠 달린다. 급할 때 · 크론이 막혔을 때는 이 스크립트를 개발 PC 에서 돌린다. */
export const SUPPORT_SYNC_COMMAND = "npx tsx scripts/run-support-full-sync.ts";

export interface SyncRunLite {
  startedAt: string;
  completedAt: string | null;
  status: string;
  deactivatedCount: number;
  errorMessage: string | null;
}

export interface SyncSourceRaw {
  source: string;
  kind: "job" | "support";
  /** 가장 최근 실행(상태 무관) */
  lastRun: SyncRunLite | null;
  /** 가장 최근 성공(success · partial) — 공고는 청크 하나만 성공해도 여기 잡힌다 */
  lastOk: SyncRunLite | null;
  /** 공고만: 목록 끝까지 받고 끝난 공고 끄기까지 간 가장 최근 실행 */
  lastComplete: SyncRunLite | null;
  lastFailed: SyncRunLite | null;
}

export type SyncHealthLevel = "ok" | "warn" | "stale";

export interface SyncSourceHealth {
  source: string;
  label: string;
  kind: "job" | "support";
  level: SyncHealthLevel;
  /** 기준 판단에 쓴 "제대로 끝난" 시각(공고: 끝까지 돈 실행, 지원금: 마지막 성공). 없으면 null */
  lastGoodAt: string | null;
  /** 공고만: 청크 하나라도 성공한 마지막 시각(끝까지 못 간 날도 여기 찍힌다) */
  lastOkAt: string | null;
  lastFailedAt: string | null;
  /** 마지막 실패 이유 요약 — 마지막 실패가 마지막 정상보다 나중일 때만(이미 회복한 옛 실패는 보이지 않게 아래 note 로) */
  failureLabel: string | null;
  failureDetail: string | null;
  staleDays: number;
  /** 사람이 읽을 한 줄 상태 */
  note: string;
}

export interface DataSyncHealth {
  sources: SyncSourceHealth[];
  hasProblem: boolean;
  /** 출처 중 가장 나쁜 상태 — 카드 테두리 색(빨강은 stale 일 때만, 주의는 노랑) */
  worstLevel: SyncHealthLevel;
  supportCommand: string;
}

const LEVEL_RANK: Record<SyncHealthLevel, number> = { ok: 0, warn: 1, stale: 2 };

export function worstSyncLevel(levels: SyncHealthLevel[]): SyncHealthLevel {
  return levels.reduce<SyncHealthLevel>((worst, level) => (LEVEL_RANK[level] > LEVEL_RANK[worst] ? level : worst), "ok");
}

const DAY_MS = 86_400_000;

function runTime(run: SyncRunLite | null): string | null {
  return run ? (run.completedAt ?? run.startedAt) : null;
}

function ms(iso: string): number {
  return new Date(iso).getTime();
}

function daysBetween(fromIso: string, nowMs: number): number {
  return Math.floor((nowMs - ms(fromIso)) / DAY_MS);
}

/** 순수 판정(단위 테스트 대상). */
export function evaluateSyncSource(raw: SyncSourceRaw, nowMs: number): SyncSourceHealth {
  const staleDays = raw.kind === "job" ? JOB_STALE_DAYS : SUPPORT_STALE_DAYS;
  const good = raw.kind === "job" ? raw.lastComplete : raw.lastOk;
  const lastGoodAt = runTime(good);
  const lastFailedAt = runTime(raw.lastFailed);
  const failedAfterGood =
    !!raw.lastFailed && (!good || ms(raw.lastFailed.startedAt) > ms(good.startedAt));
  const failure = failedAfterGood ? classifySyncFailure(raw.lastFailed?.errorMessage) : null;

  const tooOld = !lastGoodAt || nowMs - ms(lastGoodAt) > staleDays * DAY_MS;
  const stuck = raw.lastRun?.status === "running" && nowMs - ms(raw.lastRun.startedAt) > STUCK_RUNNING_MS;
  // 공고: 가장 최근 끝까지 간 실행이 끄기 시간 상한에서 멈췄다(남은 끝난 공고는 다음 실행 몫). 목록은 다 받았으니 갱신은 된 것.
  const capped = raw.kind === "job" && !!good && isDeactivateCappedNote(good.errorMessage);

  let level: SyncHealthLevel = "ok";
  if (tooOld) level = "stale";
  else if (failedAfterGood || stuck || capped) level = "warn";

  const parts: string[] = [];
  if (!lastGoodAt) parts.push(raw.kind === "job" ? "끝까지 마친 동기화 기록이 없습니다" : "성공한 동기화 기록이 없습니다");
  else if (tooOld) parts.push(`${daysBetween(lastGoodAt, nowMs)}일째 갱신 안 됨 (기준 ${staleDays}일)`);
  // 주의(노랑)일 때 "정상"을 앞에 두면 배지("주의")와 말이 어긋난다 — 정상일 때만 쓰고, 주의면 아래 이유만 적는다.
  else if (level === "ok") parts.push("정상");
  if (failedAfterGood && !tooOld) parts.push("마지막으로 제대로 끝난 뒤에 실패한 실행이 있습니다");
  if (capped) parts.push("끝난 공고 끄기가 시간 상한에서 멈췄습니다 — 남은 공고는 다음 실행이 이어서 끕니다");
  if (raw.kind === "job" && raw.lastOk && (!good || ms(raw.lastOk.startedAt) > ms(good.startedAt))) {
    // 청크 몇 개는 성공했지만 끝까지 못 가 끝난 공고 끄기가 안 된 상태(12월 첫 주가 그랬다).
    parts.push("최근 실행은 중간까지만 돌았습니다 — 끝난 공고가 게시 중으로 남습니다");
  }
  if (stuck) parts.push("마지막 실행이 끝 기록 없이 멈춰 있습니다(시간 제한에 잘림)");

  return {
    source: raw.source,
    label: syncSourceLabel(raw.source),
    kind: raw.kind,
    level,
    lastGoodAt,
    lastOkAt: raw.kind === "job" ? runTime(raw.lastOk) : lastGoodAt,
    lastFailedAt,
    failureLabel: failure?.label ?? null,
    failureDetail: failedAfterGood ? shortenSyncError(raw.lastFailed?.errorMessage) || null : null,
    staleDays,
    note: parts.join(" · "),
  };
}

type AdminClient = NonNullable<ReturnType<typeof createAdminSupabaseClient>>;

function toLite(row: Record<string, unknown> | null): SyncRunLite | null {
  if (!row) return null;
  return {
    startedAt: String(row.started_at),
    completedAt: (row.completed_at as string | null) ?? null,
    status: String(row.status ?? ""),
    deactivatedCount: Number(row.deactivated_count ?? 0),
    errorMessage: (row.error_message as string | null) ?? null,
  };
}

const RUN_COLUMNS = "started_at, completed_at, status, deactivated_count, error_message";

/**
 * "끝까지 마친 실행" PostgREST or 조건: 끈 건수가 있거나(표시 전 옛 기록) 끄기 단계 표시가 있다.
 * supabase-js 의 or() 는 따옴표 밖 공백을 지우므로 머리말에서 공백을 뺀 "끄기*"(like 의 *)로 찾는다.
 */
export const COMPLETE_RUN_FILTER = `deactivated_count.gt.0,error_message.like.${DEACTIVATE_NOTE_PREFIX.trim()}*`;

async function latest(
  admin: AdminClient,
  table: "job_sync_runs" | "support_sync_runs",
  source: string | null,
  filter: "any" | "ok" | "complete" | "failed" | "success" | "problem",
): Promise<SyncRunLite | null> {
  let query = admin.from(table).select(RUN_COLUMNS);
  if (source) query = query.eq("provider", source);
  if (filter === "ok" || filter === "complete") query = query.in("status", ["success", "partial"]);
  // 고용24 는 청크마다 기록이 하나씩 생긴다. 목록 끝까지 간 청크만 끝난 공고를 끈다(job-sync.service reachedEnd).
  // 끝까지 간 실행 = 끄기 단계 표시(error_message 가 "끄기 …", lib/sync/sync-failure.ts)가 있는 성공.
  // 표시가 생기기 전 옛 기록은 끈 건수가 있는 성공으로 본다. 표시 덕에 사회복지시설처럼 하루 끈 건수가 0인 날도 끝까지 마친 것으로 잡힌다.
  if (filter === "complete") query = query.or(COMPLETE_RUN_FILTER);
  if (filter === "failed") query = query.eq("status", "failed");
  // 지원금은 한 사이클에 한 줄이라 success 만 "제대로 끝남". 내리기를 보류한 partial 은 문제로 보고 이유를 보여 준다
  if (filter === "success") query = query.eq("status", "success");
  if (filter === "problem") query = query.in("status", ["failed", "partial"]);
  const { data, error } = await query.order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`${table} 조회 실패: ${error.message}`);
  return toLite(data as Record<string, unknown> | null);
}

/** 대시보드 카드용. DB 연결이 없으면 null. job_sync_runs 는 수백 행이라 조회는 가볍다((provider, started_at) 인덱스). */
export async function getDataSyncHealth(nowMs: number = Date.now()): Promise<DataSyncHealth | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) return null;

  const jobRaws = await Promise.all(
    JOB_SYNC_SOURCES.map(async (source): Promise<SyncSourceRaw> => {
      const [lastRun, lastOk, lastComplete, lastFailed] = await Promise.all([
        latest(admin, "job_sync_runs", source, "any"),
        latest(admin, "job_sync_runs", source, "ok"),
        latest(admin, "job_sync_runs", source, "complete"),
        latest(admin, "job_sync_runs", source, "failed"),
      ]);
      return { source, kind: "job", lastRun, lastOk, lastComplete, lastFailed };
    }),
  );

  // 예시(mock) 실행이 정상으로 잡히지 않게 출처를 가린다
  const [supportRun, supportOk, supportFailed] = await Promise.all([
    latest(admin, "support_sync_runs", "public_service", "any"),
    latest(admin, "support_sync_runs", "public_service", "success"),
    latest(admin, "support_sync_runs", "public_service", "problem"),
  ]);
  const supportRaw: SyncSourceRaw = {
    source: "public_service",
    kind: "support",
    lastRun: supportRun,
    lastOk: supportOk,
    lastComplete: null,
    lastFailed: supportFailed,
  };

  const sources = [...jobRaws, supportRaw].map((raw) => evaluateSyncSource(raw, nowMs));
  return {
    sources,
    hasProblem: sources.some((s) => s.level !== "ok"),
    worstLevel: worstSyncLevel(sources.map((s) => s.level)),
    supportCommand: SUPPORT_SYNC_COMMAND,
  };
}
