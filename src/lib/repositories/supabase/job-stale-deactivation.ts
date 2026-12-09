/*
  끝난(이번 동기화에서 다시 안 보인) 공고 끄기를 나눠서 한다 — JobRepository.deactivateStale 의 Supabase 구현이 쓴다.

  예전에는 UPDATE 한 번으로 조건에 맞는 공고를 다 껐다. 고용24 는 하루 수천~수만 건이 대상이라(밀리면 8.8만 건)
  한 문장이 DB 제한 시간(authenticator statement_timeout 8초)을 넘겨 57014 로 실패했고, 그날 사이클 전체가
  실패로 끝나 마감 공고가 게시 중으로 계속 쌓였다(12월 첫 주 10번 중 7번).

  그래서:
  1. 대상 id 를 fetched_at 오름차순으로 한 쪽(최대 1000건, PostgREST 상한)씩 읽는다.
     게시 중 공고만 담은 부분 색인 idx_jobs_external_fetched_active(0116)를 탄다. 그 색인이 아직 없으면
     (external_source, fetched_at) 색인을 오래된 쪽부터 훑으며 이미 꺼진 옛 공고(14만 건+, 매일 는다)를 is_active 로
     거르는데, 이건 꺼진 공고가 쌓일수록 첫 쪽 찾기가 느려진다(12/9 실측 1000건 0.2초 — 언젠가 8초에 닿는다).
     다음 쪽은 마지막 fetched_at 이상부터 읽어 앞에서 거른 꺼진 공고를 다시 훑지 않는다.
     같은 시각이 겹쳐도 앞 쪽 공고는 이미 꺼져 is_active 조건에서 빠지므로 다시 나오지 않는다.
  2. 그 id 를 BATCH 건씩 끈다. jobs 는 인덱스(pgroonga 포함)가 많고 is_active 가 바뀌면 공고 검색 사본(jobs_search)
     트리거도 돌아 한 행 약 4ms — 100건이면 0.5초 안팎. in.(…) 이 주소에 실리므로 길이도 짧게(uuid 100개 ≈ 3.7KB).
     DB 가 붐벼 한 묶음이 시간 초과면 반으로 쪼개 다시 한다(바닥 MIN_BATCH).
  3. deadlineAt 을 넘기면 거기서 멈춘다(크론 300초 제한에 잘리지 않게). 남은 공고는 fetched_at 이 그대로 옛날이라
     다음 사이클의 끄기가 이어서 끈다.
  4. 도중에 실패하면 그때까지 실제로 끈 건수를 실은 StaleDeactivationError 로 던진다(실행 기록에 부분 건수를 남기게).
*/

export interface StaleJobRow {
  id: string;
  fetchedAt: string;
}

/** 끄기에 필요한 DB 작업 두 가지. 실제 구현은 Supabase, 테스트는 가짜. */
export interface StaleJobStore {
  /** externalSource 의 게시 중 공고 중 fetched_at < before (그리고 >= from) 를 fetched_at 오름차순으로 limit 건. */
  listStale(params: { externalSource: string; before: string; from?: string; limit: number }): Promise<StaleJobRow[]>;
  /** 이 id 들 중 아직 게시 중이고 fetched_at < before 인 공고를 끄고, 실제로 끈 건수를 돌려준다. */
  deactivate(params: { ids: string[]; before: string; closedAt: string }): Promise<number>;
}

export interface DeactivateStaleOptions {
  /** 이 시각(ms, Date.now 기준)을 넘기면 새 묶음을 시작하지 않는다. 없으면 시작부터 DEFAULT_BUDGET_MS. */
  deadlineAt?: number;
  pageSize?: number;
  batchSize?: number;
  concurrency?: number;
  now?: () => number;
}

export interface DeactivateStaleResult {
  deactivated: number;
  /** 대상이 더 없을 때까지 다 껐는지. false 면 시간 상한 등으로 멈췄다(남은 건 다음 실행에서). */
  finished: boolean;
}

export const STALE_PAGE_SIZE = 1000;
export const STALE_BATCH_SIZE = 100;
export const STALE_MIN_BATCH = 25;
export const STALE_CONCURRENCY = 4;
/** deadlineAt 을 안 주면 쓰는 시간. 크론(300초)에서 목록 받기 뒤에 부르므로 넉넉히 짧게. */
export const STALE_DEFAULT_BUDGET_MS = 120_000;
/** 이상 데이터로 끝없이 돌지 않게(1000 × 500 = 50만 건). */
const MAX_PAGES = 500;

/**
 * DB 가 붐벼서 난 시간 초과인지 — 묶음을 쪼개 다시 할 만한 오류.
 * statement_timeout(57014)과 lock_timeout(55P03, 다른 쓰기가 같은 행을 잡고 있을 때)을 함께 본다.
 */
export function isStatementTimeout(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /statement timeout|lock timeout|\b57014\b|\b55P03\b/i.test(message);
}

/** 끄기 도중 실패. 메시지는 원래 오류 그대로(실패 이유 분류가 같게), deactivated 는 실패 전까지 실제로 끈 건수. */
export class StaleDeactivationError extends Error {
  readonly deactivated: number;
  constructor(cause: unknown, deactivated: number) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "StaleDeactivationError";
    this.deactivated = deactivated;
  }
}

/** 오류가 끄기 도중 실패라면 그 전까지 끈 건수, 아니면 0. */
export function deactivatedBeforeError(error: unknown): number {
  if (error instanceof StaleDeactivationError) return error.deactivated;
  const n = (error as { deactivated?: unknown } | null)?.deactivated;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

export async function deactivateStaleInBatches(
  store: StaleJobStore,
  externalSource: string,
  before: string,
  options: DeactivateStaleOptions = {},
): Promise<DeactivateStaleResult> {
  const now = options.now ?? Date.now;
  // NaN 이 오면 비교가 늘 거짓이라 상한이 사라진다 — 기본 시간으로. (Infinity 는 일부러 상한 없이 — 로컬 전량 스크립트)
  const deadlineAt =
    options.deadlineAt === undefined || Number.isNaN(options.deadlineAt) ? now() + STALE_DEFAULT_BUDGET_MS : options.deadlineAt;
  const pageSize = Math.max(1, Math.min(1000, options.pageSize ?? STALE_PAGE_SIZE));
  const concurrency = Math.max(1, options.concurrency ?? STALE_CONCURRENCY);
  let batchSize = Math.max(1, options.batchSize ?? STALE_BATCH_SIZE);
  const minBatch = Math.min(STALE_MIN_BATCH, batchSize);
  const closedAt = new Date(now()).toISOString();

  // 실제로 끈 건수. 묶음이 성공할 때마다 더해, 도중에 실패해도 그때까지 끈 수를 알 수 있게 한다.
  let deactivated = 0;

  // 시간 초과면 반으로 쪼개 다시. 이후 묶음도 줄인 크기로 간다(붐비는 동안 같은 실패를 되풀이하지 않게).
  async function runBatch(ids: string[]): Promise<void> {
    try {
      // `deactivated += await …` 로 쓰면 기다리기 전 값에 더해 동시에 끝난 묶음 몫을 잃는다 — 받은 뒤에 더한다.
      const n = await store.deactivate({ ids, before, closedAt });
      deactivated += n;
    } catch (error) {
      if (!isStatementTimeout(error) || ids.length <= minBatch) throw error;
      const half = Math.ceil(ids.length / 2);
      batchSize = Math.max(minBatch, Math.min(batchSize, half));
      await runBatch(ids.slice(0, half));
      await runBatch(ids.slice(half));
    }
  }

  try {
    let from: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      if (now() >= deadlineAt) return { deactivated, finished: false };
      const rows = await store.listStale({ externalSource, before, from, limit: pageSize });
      if (rows.length === 0) return { deactivated, finished: true };

      const ids = rows.map((r) => r.id);
      const pageStart = deactivated;
      let offset = 0;
      while (offset < ids.length) {
        if (now() >= deadlineAt) return { deactivated, finished: false };
        const group: string[][] = [];
        for (let i = 0; i < concurrency && offset < ids.length; i++) {
          group.push(ids.slice(offset, offset + batchSize));
          offset += batchSize;
        }
        // 같이 보낸 묶음이 다 끝날 때까지 기다린 뒤 실패를 던진다 — 먼저 실패해도 옆 묶음이 끈 건수까지 센다.
        const settled = await Promise.allSettled(group.map((batch) => runBatch(batch)));
        const failed = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed) throw failed.reason;
      }

      if (rows.length < pageSize) return { deactivated, finished: true };
      // 한 쪽을 다 끄려 했는데 한 건도 안 꺼졌으면 같은 쪽을 계속 읽게 된다 — 멈추고 다음 실행에 맡긴다.
      if (deactivated === pageStart) return { deactivated, finished: false };
      from = rows[rows.length - 1].fetchedAt;
    }
    return { deactivated, finished: false };
  } catch (error) {
    throw new StaleDeactivationError(error, deactivated);
  }
}
