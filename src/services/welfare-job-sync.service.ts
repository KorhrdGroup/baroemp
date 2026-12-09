import "server-only";
import { normalizedJobToJobInput } from "@/features/jobs/providers/to-job-input";
import { SSIS_WELFARE_SOURCE, SsisWelfareJobProvider } from "@/features/jobs/providers/ssis-welfare-provider";
import type { NormalizedJob } from "@/features/jobs/providers/types";
import { getJobRepository, getJobSyncRunRepository } from "@/lib/repositories";
import { deactivatedBeforeError } from "@/lib/repositories/supabase/job-stale-deactivation";
import { deactivateStageNote, deactivationFailureMessage } from "@/lib/sync/sync-failure";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { alertSyncFailure } from "@/services/sync-failure-alert.service";
import type { JobSyncSummary } from "@/types";

/*
  사회복지시설 구인정보(한국사회보장정보원) 전량 동기화. 매일 고용24 동기화 뒤에 돈다(/api/cron/sync-welfare-jobs).

  1. 전국 목록을 100건씩 끝까지 받는다(약 1,700건 · 18번 호출 — 하루 한도 10,000건 안).
  2. 고용24 에 이미 있는 같은 공고는 넣지 않는다(같은 시설 + 비슷한 제목, 또는 같은 직종 + 게시일 30일 안).
     같은 공고가 두 번 보이지 않게 — 고용24 쪽이 원문 링크 · 상세가 더 풍부해서 그쪽을 남긴다.
  3. 나머지를 jobs 에 (external_source=ssis_welfare, external_id=시설코드-순번) 로 넣거나 고친다.
  4. 끝까지 받았으면, 이번에 안 보인(마감 · 내려감 · 고용24 와 겹치게 된) 예전 공고는 끈다(이 출처만).
*/

const MAX_PAGES = 40;
const PAGE_SIZE = 100;

function norm(s: string | undefined): string {
  return (s ?? "")
    .replace(/[\s[\]()<>『』「」【】"'·.,:\-_/~!]|끌어올림|끌올|재공고|공고|채용|모집|구인|모십니다|\d{4}년/g, "")
    .toLowerCase();
}

/** 두 글자씩 나눈 조각의 겹침 비율(0~1). 제목이 조금 달라도 같은 공고를 알아본다. */
function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const ga = grams(a);
  const gb = grams(b);
  let overlap = 0;
  for (const [g, n] of ga) overlap += Math.min(n, gb.get(g) ?? 0);
  return (2 * overlap) / Math.max(1, a.length - 1 + (b.length - 1));
}

interface Work24Lite {
  company_name: string;
  title: string;
  posted_at: string | null;
}

/** 이 시설들이 고용24 에 올린 열린 공고(최근 120일). */
async function loadWork24ByCompany(names: string[]): Promise<Map<string, Work24Lite[]>> {
  const map = new Map<string, Work24Lite[]>();
  const client = createAdminSupabaseClient();
  if (!client || names.length === 0) return map;
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
  for (let i = 0; i < names.length; i += 80) {
    const { data, error } = await client
      .from("jobs")
      .select("company_name, title, posted_at")
      .eq("external_source", "work24")
      .eq("is_active", true)
      .gte("posted_at", since)
      .in("company_name", names.slice(i, i + 80))
      .limit(5000);
    if (error) throw new Error(`고용24 겹침 확인 실패: ${error.message}`);
    for (const row of (data ?? []) as Work24Lite[]) {
      const list = map.get(row.company_name) ?? [];
      list.push(row);
      map.set(row.company_name, list);
    }
  }
  return map;
}

export function isDuplicateOfWork24(job: NormalizedJob, candidates: Work24Lite[]): boolean {
  const t = norm(job.title);
  const occ = norm(job.occupationName);
  const posted = job.postedAt ? Date.parse(job.postedAt) : NaN;
  return candidates.some((c) => {
    const ct = norm(c.title);
    if (similarity(t, ct) >= 0.55) return true;
    if (!occ || !ct.includes(occ)) return false;
    const cp = c.posted_at ? Date.parse(c.posted_at) : NaN;
    return Number.isFinite(posted) && Number.isFinite(cp) && Math.abs(posted - cp) <= 30 * 86_400_000;
  });
}

export async function syncWelfareJobs(
  options: { triggeredBy?: string; /** true 면 받아서 거르기까지만 하고 저장 · 끄기는 하지 않는다(시험용). */ dryRun?: boolean } = {},
): Promise<JobSyncSummary & { duplicateOfWork24: number; openCount?: number; sample?: NormalizedJob[] }> {
  const startedAt = new Date().toISOString();
  const apiKey = process.env.WELFARE_JOB_API_KEY?.trim();
  const base = {
    provider: SSIS_WELFARE_SOURCE,
    fetchedCount: 0,
    newCount: 0,
    updatedCount: 0,
    duplicateCount: 0,
    deactivatedCount: 0,
    errorCount: 0,
    isMock: false,
    reachedEnd: false,
    startedAt,
    completedAt: startedAt,
    duplicateOfWork24: 0,
  };
  if (!apiKey) return { ...base, errorCount: 1, errorMessage: "WELFARE_JOB_API_KEY 미설정" };

  const provider = new SsisWelfareJobProvider(apiKey);
  const syncRunRepo = getJobSyncRunRepository();
  const run = options.dryRun
    ? { id: "" }
    : await syncRunRepo.create({ provider: SSIS_WELFARE_SOURCE, startedAt, status: "running", triggeredBy: options.triggeredBy });
  const jobRepo = getJobRepository();
  const summary = { ...base };
  let deactivating = false;

  try {
    // 1. 전량 받기
    const all: NormalizedJob[] = [];
    let rawCount = 0;
    let totalCount = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const result = await provider.searchJobs({ page, pageSize: PAGE_SIZE });
      all.push(...result.jobs);
      rawCount += result.rawCount ?? result.jobs.length;
      totalCount = result.totalCount;
      if (!result.hasMore || result.jobs.length === 0) break;
    }
    // "끝까지 받음"은 받은 원본 수가 API 가 알려 준 전체의 95% 이상일 때만. 중간에 빈 페이지가 와서 일찍 멈춘 날
    // 지난 공고 끄기를 하면 복지 공고가 하루 통째로 사라진다.
    summary.reachedEnd = totalCount > 0 && rawCount >= totalCount * 0.95;
    summary.fetchedCount = all.length;

    // 2. 열린 공고만, 고용24 와 겹치는 것 빼기
    const open = all.filter((j) => j.isActive);
    const work24 = await loadWork24ByCompany([...new Set(open.map((j) => j.companyName))]);
    // 받는 사이 목록이 바뀌어 같은 공고가 두 페이지에 실리면, 동시에 넣다가 한 건이 실패로 잡힌다 — 먼저 하나로.
    const unique = [...new Map(open.map((j) => [j.externalId, j])).values()];
    const fresh = unique.filter((j) => {
      const dup = isDuplicateOfWork24(j, work24.get(j.companyName) ?? []);
      if (dup) summary.duplicateOfWork24 += 1;
      return !dup;
    });
    summary.duplicateCount = summary.duplicateOfWork24;

    if (options.dryRun) {
      return { ...summary, openCount: open.length, newCount: fresh.length, sample: fresh.slice(0, 5), completedAt: new Date().toISOString() };
    }

    // 3. 넣기 · 고치기
    // jobs 의 유일 인덱스가 조건부(WHERE …)라 묶음 upsert(ON CONFLICT)는 운영에서 늘 실패하고 한 건씩으로 넘어간다.
    // 그래서 처음부터 한 건씩, 10건씩 동시에 넣는다(약 1,500건 기준 수십 초).
    const CONCURRENCY = 10;
    for (let i = 0; i < fresh.length; i += CONCURRENCY) {
      const results = await Promise.allSettled(
        fresh.slice(i, i + CONCURRENCY).map((j) => jobRepo.upsertExternal(normalizedJobToJobInput(j))),
      );
      for (const r of results) {
        if (r.status === "fulfilled") {
          if (r.value.isNew) summary.newCount += 1;
          else summary.updatedCount += 1;
        } else {
          summary.errorCount += 1;
          if (summary.errorCount <= 3) console.error("[welfare-job-sync] 저장 실패:", r.reason instanceof Error ? r.reason.message : r.reason);
        }
      }
    }

    // 4. 끝까지 받았을 때만, 이번에 안 넣은 예전 공고를 끈다(이 출처만).
    // 끄기까지 간 실행은 표시를 남긴다 — 하루 마감 0건인 날도 대시보드가 "끝까지 마침"으로 본다(data-sync-health.service).
    let stageNote: string | undefined;
    if (summary.reachedEnd) {
      deactivating = true;
      const result = await jobRepo.deactivateStale(SSIS_WELFARE_SOURCE, startedAt);
      deactivating = false;
      summary.deactivatedCount = result.deactivated;
      stageNote = deactivateStageNote(result.finished);
    }

    summary.completedAt = new Date().toISOString();
    await syncRunRepo.update(run.id, {
      completedAt: summary.completedAt,
      status: summary.errorCount > 0 ? "partial" : "success",
      fetchedCount: summary.fetchedCount,
      newCount: summary.newCount,
      updatedCount: summary.updatedCount,
      duplicateCount: summary.duplicateCount,
      deactivatedCount: summary.deactivatedCount,
      errorCount: summary.errorCount,
      ...(stageNote ? { errorMessage: stageNote } : {}),
    });
    return summary;
  } catch (err) {
    // 끄기 도중 실패면 앞 묶음에서 이미 끈 건수를 기록에 남긴다(job-sync.service 와 같게).
    const partialDeactivated = deactivating ? deactivatedBeforeError(err) : 0;
    const errorMessage = deactivationFailureMessage(err instanceof Error ? err.message : String(err), partialDeactivated);
    summary.deactivatedCount = partialDeactivated;
    summary.completedAt = new Date().toISOString();
    if (options.dryRun) return { ...summary, errorCount: summary.errorCount + 1, errorMessage };
    try {
      await syncRunRepo.update(run.id, {
        completedAt: summary.completedAt,
        status: "failed",
        fetchedCount: summary.fetchedCount,
        newCount: summary.newCount,
        updatedCount: summary.updatedCount,
        duplicateCount: summary.duplicateCount,
        deactivatedCount: partialDeactivated,
        errorCount: summary.errorCount + 1,
        errorMessage,
      });
    } finally {
      // job_sync_runs 에만 남으면 아무도 못 본다 — 운영자 문자(같은 이유는 3일에 한 번).
      await alertSyncFailure(SSIS_WELFARE_SOURCE, errorMessage);
    }
    return { ...summary, errorCount: summary.errorCount + 1, errorMessage };
  }
}
