import { getJobProvider, isUsingMockJobProvider } from "@/features/jobs/providers";
import { normalizedJobToJobInput } from "@/features/jobs/providers/to-job-input";
import { getJobRepository, getJobSyncRunRepository } from "@/lib/repositories";
import { deactivatedBeforeError } from "@/lib/repositories/supabase/job-stale-deactivation";
import { deactivateStageNote, deactivationFailureMessage } from "@/lib/sync/sync-failure";
import { alertSyncFailure } from "@/services/sync-failure-alert.service";
import type { JobSyncRunStatus, JobSyncSummary } from "@/types";

/**
 * 끝난 공고 끄기(deactivateStale)를 멈출 시각 = 이 실행 시작 + 이 값.
 * 크론은 한 청크에 300초(maxDuration)라, 목록 받기에 쓴 시간을 빼고 남은 만큼만 끈다.
 * 다 못 끈 공고는 다음 날 사이클이 이어서 끈다(fetched_at 이 그대로 옛날이라 다시 대상이 된다).
 * 환경변수가 숫자가 아니면(오타 · 빈 값) 기본값 — NaN 이 그대로 가면 마감 비교가 늘 거짓이라 시간 상한이 아예 안 걸린다(크론 300초에 잘림).
 */
const DEFAULT_DEACTIVATE_DEADLINE_MS = 240_000;
/** 목록 받기가 오래 걸렸어도 끄기에 최소한 이만큼은 준다. */
const DEACTIVATE_MIN_WINDOW_MS = 20_000;
/**
 * 어떤 경우에도 이 실행 시작 + 이 값을 넘기지 않는다. 크론 300초에서 실행 기록(job_sync_runs) 마무리 쓰기 몫 10초를 남긴다
 * — 최소 20초 창이나 큰 환경변수 값 때문에 300초를 넘기면 기록이 "running" 으로 남고 끈 건수도 잃는다.
 */
export const DEACTIVATE_HARD_LIMIT_MS = 290_000;

export function deactivateDeadlineMs(raw: string | undefined): number {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(n) && n > 0 ? n : DEFAULT_DEACTIVATE_DEADLINE_MS;
}

export function deactivateDeadline(
  startedAtMs: number,
  nowMs: number,
  deadlineMs: number = deactivateDeadlineMs(process.env.JOB_SYNC_DEACTIVATE_DEADLINE_MS),
): number {
  const wanted = Math.max(startedAtMs + deadlineMs, nowMs + DEACTIVATE_MIN_WINDOW_MS);
  return Math.min(wanted, startedAtMs + DEACTIVATE_HARD_LIMIT_MS);
}

export interface SyncJobsOptions {
  /** 이번 실행에서 순회를 시작할 페이지 (청크 체인용, 기본 1). */
  startPage?: number;
  /** 1회 Sync에서 순회할 최대 페이지 수 (전국 공고를 한 번에 무리하게 수집하지 않기 위한 안전장치). */
  maxPages?: number;
  /** Work24 display 파라미터 (최대 100). */
  pageSize?: number;
  /**
   * deactivateStale 기준 시각. 여러 청크로 나눠 도는 전량 사이클에서는 사이클 시작 시각을
   * 모든 청크에 전달해, 마지막 청크(reachedEnd)에서만 "사이클 전체에서 안 보인" 공고를 비활성화한다.
   */
  staleBefore?: string;
  /**
   * 끝난 공고 끄기를 멈출 시각(ms). 없으면 크론 기준(deactivateDeadline — 시작 + 240초, 최대 290초).
   * 시간 제한이 없는 로컬 전량 스크립트(scripts/sync-jobs.ts)는 Infinity 로 다 끈다.
   */
  deactivateDeadlineAt?: number;
  /**
   * 목록 받기를 멈출 시각(ms). 지나면 다음 회차를 시작하지 않고 멈춘 쪽 번호(nextStartPage)를 돌려준다 —
   * 크론은 그 쪽부터 다음 묶음을 부른다. 고용24가 느린 밤에 재시도가 쌓여 300초 한도에 잘리면
   * 실패 기록 · 운영자 문자 · 다음 묶음 호출이 모두 빠지기 때문이다. 없으면 제한 없음(로컬 스크립트).
   */
  fetchDeadlineAt?: number;
  triggeredBy?: string;
}

/**
 * Job Sync Service: 외부 Provider -> Normalize -> jobs DB Upsert.
 *
 * 1. Provider 호출 (batch pagination, API 제한을 고려해 maxPages까지만 순회)
 * 2. NormalizedJob -> JobInput 변환
 * 3. (externalSource, externalId) 기준 upsert (신규/수정 집계)
 * 4. 이번 Sync에서 다시 보이지 않은 기존 공고는 삭제 대신 비활성화(deactivateStale)
 * 5. job_sync_runs에 실행 이력 기록 (관리자 대시보드 "데이터 동기화" 카드)
 * 6. 실패하면 운영자 문자(alertSyncFailure — 같은 이유는 3일에 한 번)
 *
 * WORK24_API_KEY가 없어 MockJobProvider가 활성화된 경우에도 동일한 흐름으로 동작한다
 * (반환값의 isMock=true로 관리자 화면에 명확히 표시한다).
 */
export async function syncJobsFromProvider(options: SyncJobsOptions = {}): Promise<JobSyncSummary> {
  const provider = getJobProvider();
  const providerName = provider.getProviderName();
  const isMock = isUsingMockJobProvider();
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();

  const syncRunRepo = getJobSyncRunRepository();
  const run = await syncRunRepo.create({
    provider: providerName,
    startedAt,
    status: "running",
    triggeredBy: options.triggeredBy,
  });

  const jobRepo = getJobRepository();
  const startPage = Math.max(1, options.startPage ?? 1);
  const maxPages = options.maxPages ?? Number(process.env.JOB_SYNC_MAX_PAGES ?? 20);
  const lastPage = startPage + maxPages - 1;
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? Number(process.env.WORK24_DISPLAY_SIZE ?? 50)));

  let fetchedCount = 0;
  let newCount = 0;
  let updatedCount = 0;
  const duplicateCount = 0;
  let errorCount = 0;
  const fetchStartedAt = new Date().toISOString();

  // Provider의 공고 목록 끝까지 도달했는지 여부. 페이지 제한(maxPages)에 걸려 일부만
  // 가져온 부분 동기화에서는 false로 남는다.
  let reachedEnd = false;
  // 목록 받기 시간 예산(fetchDeadlineAt)에 걸려 멈췄으면, 다음 묶음이 이어 받을 쪽 번호.
  let nextStartPage: number | undefined;
  // 끝난 공고 끄기 단계에서 난 실패인지(그때만 오류에 실린 부분 끈 건수를 기록한다).
  let deactivating = false;

  // 전량(6만+건) 동기화를 서버리스 크론의 실행시간 한도 안에 끝내기 위해
  // 페이지 fetch는 소규모 병렬, 저장은 페이지 단위 배치 upsert로 처리한다.
  const fetchConcurrency = Math.max(1, Number(process.env.JOB_SYNC_FETCH_CONCURRENCY ?? 5));

  try {
    outer: for (let windowStart = startPage; windowStart <= lastPage; windowStart += fetchConcurrency) {
      // 첫 회차는 늘 돈다(멈춘 쪽에서 다시 시작해도 한 걸음은 나아가게).
      if (options.fetchDeadlineAt !== undefined && windowStart > startPage && Date.now() >= options.fetchDeadlineAt) {
        nextStartPage = windowStart;
        break outer;
      }
      const pages: number[] = [];
      for (let p = windowStart; p <= Math.min(lastPage, windowStart + fetchConcurrency - 1); p++) pages.push(p);
      const results = await Promise.all(pages.map((p) => provider.searchJobs({ page: p, pageSize })));

      const windowInputs = results.map((result) => {
        const inputs = [];
        for (const normalized of result.jobs) {
          try {
            inputs.push(normalizedJobToJobInput(normalized));
          } catch (err) {
            if (process.env.NODE_ENV !== "production") {
              console.error("[JobSyncService] 매핑 실패:", err instanceof Error ? err.message : err);
            }
            errorCount++;
          }
        }
        return inputs;
      });

      const batches = await Promise.all(windowInputs.map((inputs) => jobRepo.upsertExternalMany(inputs)));
      for (let i = 0; i < results.length; i++) {
        fetchedCount += results[i].jobs.length;
        newCount += batches[i].newCount;
        updatedCount += batches[i].updatedCount;
        errorCount += batches[i].errorCount;
      }

      if (results.some((r) => r.jobs.length === 0 || !r.hasMore)) {
        reachedEnd = true;
        break outer;
      }
    }

    // 전량을 다 훑은 실행에서만 미수집 공고를 비활성화한다.
    // 부분 동기화(페이지 제한)에서 이걸 실행하면 "이번에 안 가져온" 정상 공고가 전부 꺼진다.
    let deactivatedCount = 0;
    let stageNote: string | undefined;
    if (reachedEnd) {
      deactivating = true;
      const result = await jobRepo.deactivateStale(providerName, options.staleBefore ?? fetchStartedAt, {
        deadlineAt: options.deactivateDeadlineAt ?? deactivateDeadline(startedAtMs, Date.now()),
      });
      deactivating = false;
      deactivatedCount = result.deactivated;
      // 끝까지 간 실행 표시(끈 건수 0이어도) · 시간 상한에서 멈췄는지 — 대시보드 카드가 읽는다(data-sync-health.service).
      stageNote = deactivateStageNote(result.finished);
    } else if (nextStartPage !== undefined) {
      stageNote = `시간 예산에서 멈춤: ${nextStartPage}쪽부터 다음 묶음이 이어 받음`;
    }
    const completedAt = new Date().toISOString();
    const status: JobSyncRunStatus = errorCount > 0 ? "partial" : "success";

    await syncRunRepo.update(run.id, {
      completedAt,
      status,
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount,
      errorCount,
      ...(stageNote ? { errorMessage: stageNote } : {}),
    });

    return {
      provider: providerName,
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount,
      errorCount,
      isMock,
      reachedEnd,
      ...(nextStartPage !== undefined ? { nextStartPage } : {}),
      startedAt,
      completedAt,
    };
  } catch (err) {
    const completedAt = new Date().toISOString();
    // 끄기 도중 실패면 앞 묶음에서 이미 끈 공고가 있다(되돌리지 않는다) — 기록에 그 건수를 남기고 오류 문구에도 적는다.
    const partialDeactivated = deactivating ? deactivatedBeforeError(err) : 0;
    const errorMessage = deactivationFailureMessage(err instanceof Error ? err.message : String(err), partialDeactivated);
    try {
      await syncRunRepo.update(run.id, {
        completedAt,
        status: "failed",
        fetchedCount,
        newCount,
        updatedCount,
        duplicateCount,
        deactivatedCount: partialDeactivated,
        errorCount: errorCount + 1,
        errorMessage,
      });
    } finally {
      // 실패가 job_sync_runs 에만 남아 열흘 넘게 아무도 몰랐다(12월 첫 주) — 운영자에게 알린다(기록이 실패해도).
      await alertSyncFailure(providerName, errorMessage);
    }

    return {
      provider: providerName,
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount: partialDeactivated,
      errorCount: errorCount + 1,
      isMock,
      reachedEnd,
      startedAt,
      completedAt,
      errorMessage,
    };
  }
}
