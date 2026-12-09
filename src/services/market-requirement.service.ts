import {
  getCareerRequirementRepository,
  getEmploymentDestinationRepository,
  getJobRepository,
  getJobRequirementRepository,
  getMarketSnapshotRepository,
  getOccupationRepository,
} from "@/lib/repositories";
import { extractJobRequirements } from "@/lib/career-gap/requirement-normalizer";
import { classifyJob } from "./job-destination-classifier.service";
import { isUsingMockJobProvider } from "@/features/jobs/providers";
import {
  DEFAULT_MARKET_PERIOD_DAYS,
  MARKET_SAMPLE_MAX_JOBS,
  MARKET_SNAPSHOT_CACHE_TTL_MS,
  computeMarketConfidence,
  round1,
} from "@/lib/career-gap/config";
import type { CareerGapRequirement, EmploymentDestination, Job, MarketRequirementSnapshot, MarketRequirementStat } from "@/types";

/**
 * 시장 통계 Engine (STEP 7.5 스펙 10번).
 * occupation/destination 단위로 관련 채용공고를 모아 career_requirements 각각에 대해
 * required/preferred/mention count·rate를 계산한다. AI가 임의로 만들어내는 값이 아니라
 * 항상 실제 jobs/job_requirements 데이터에서 산출한다 (스펙 49/50번 원칙).
 *
 * 공고는 직종 하나에서 "최근 공고 최대 MARKET_SAMPLE_MAX_JOBS 건"만 DB 에서 골라 읽는다(정책 스펙 12번:
 * 게시 중 공고 우선 + 최근 N일 마감 공고). 예전처럼 직종 공고를 마감 포함 통째로(요양보호사 4.5만 건)
 * 읽어 앱에서 거르지 않는다. 표본이 상한보다 작은 직종은 예전과 같은 공고가 잡힌다.
 */
export async function getRelevantJobsForScope(params: {
  occupationId?: string;
  destinationId?: string;
  periodDays?: number;
}): Promise<Job[]> {
  const { occupationId, destinationId, periodDays = DEFAULT_MARKET_PERIOD_DAYS } = params;
  if (!occupationId) return [];

  const occupation = await getOccupationRepository().findById(occupationId);
  if (!occupation?.jobCategoryCode) return [];

  const postedSince = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();
  // 게시 중 · 마감 두 번에 나눠 읽는 사이에 공고가 마감되면 같은 공고가 두 번 잡힌다 — id 로 하나만.
  const sample = uniqueJobsById(
    await getJobRepository().findMarketSample({
      jobCategory: occupation.jobCategoryCode,
      postedSince,
      limit: MARKET_SAMPLE_MAX_JOBS,
    }),
  );

  if (!destinationId) return sample;

  // 세부 취업처는 아직 공고에 저장된 값이 거의 없어(키워드 분류) 표본 안에서 가른다.
  const destinations = await getEmploymentDestinationRepository().findAll({ occupationId, status: "active" });
  return filterJobsForDestination(sample, destinationId, destinations);
}

/** 같은 공고(id)는 처음 것 하나만 — 표본 수 · 비율이 부풀지 않고, 같은 공고를 동시에 두 번 다시 쓰지 않게. */
export function uniqueJobsById(jobs: Job[]): Job[] {
  const seen = new Set<string>();
  return jobs.filter((job) => {
    if (seen.has(job.id)) return false;
    seen.add(job.id);
    return true;
  });
}

/** 저장된 취업처가 있으면 그것으로, 없으면 키워드 분류(classifyJob)로 이 취업처 공고만 남긴다. */
export function filterJobsForDestination(jobs: Job[], destinationId: string, destinations: EmploymentDestination[]): Job[] {
  return jobs.filter((job) => {
    if (job.employmentDestinationId) return job.employmentDestinationId === destinationId;
    return classifyJob(job, destinations)?.id === destinationId;
  });
}

/** 공고마다 job_requirements 를 다시 쓸 때 한꺼번에 보내는 수. 순서대로 1건씩이면 1,000건에 수십 초가 걸린다. */
const PERSIST_CONCURRENCY = 8;

/**
 * jobs -> job_requirements 추출/저장 + 집계를 함께 수행한다.
 * persist=true(기본)면 job_requirements 테이블에도 반영해, 관리자 화면에서
 * "관련 공고 보기"처럼 근거 공고를 조회할 수 있게 한다 (스펙 19번).
 */
export async function computeMarketRequirementStats(
  sampleJobs: Job[],
  requirements: CareerGapRequirement[],
  options: { persist?: boolean } = {},
): Promise<MarketRequirementStat[]> {
  const jobs = uniqueJobsById(sampleJobs);
  const sampleSize = jobs.length;
  const buckets = new Map<string, { required: number; preferred: number; mentioned: number }>();
  for (const req of requirements) buckets.set(req.id, { required: 0, preferred: 0, mentioned: 0 });

  const jobRequirementRepo = getJobRequirementRepository();
  const persist = options.persist ?? true;

  const extractedByJob = jobs.map((job) => ({ job, extracted: extractJobRequirements(job, requirements) }));

  if (persist) {
    // job_requirements 는 "근거 공고 보기"용 부산물이다. 한 공고 저장이 실패해도(동시 쓰기 · 일시 DB 오류)
    // 통계는 이미 추출한 값으로 계산되므로 경력 갭 분석 전체를 깨지 않고 로그만 남긴다.
    let failed = 0;
    let firstError: unknown;
    for (let i = 0; i < extractedByJob.length; i += PERSIST_CONCURRENCY) {
      const results = await Promise.allSettled(
        extractedByJob.slice(i, i + PERSIST_CONCURRENCY).map(({ job, extracted }) =>
          jobRequirementRepo.replaceForJob(
            job.id,
            extracted.map((e) => ({
              jobId: job.id,
              requirementId: e.requirementId,
              requirementLevel: e.requirementLevel,
              sourceText: e.sourceText,
              confidence: e.confidence,
            })),
          ),
        ),
      );
      for (const r of results) {
        if (r.status === "rejected") {
          failed += 1;
          firstError ??= r.reason;
        }
      }
    }
    if (failed > 0) {
      console.error(
        `[market-requirement] job_requirements 저장 실패 ${failed}/${extractedByJob.length}건 — 통계는 계속 계산`,
        firstError instanceof Error ? firstError.message : firstError,
      );
    }
  }

  for (const { extracted } of extractedByJob) {
    for (const e of extracted) {
      const bucket = buckets.get(e.requirementId);
      if (!bucket) continue;
      if (e.requirementLevel === "REQUIRED") bucket.required += 1;
      else if (e.requirementLevel === "PREFERRED") bucket.preferred += 1;
      else bucket.mentioned += 1;
    }
  }

  return requirements.map((req) => {
    const bucket = buckets.get(req.id)!;
    const mentionCount = bucket.required + bucket.preferred + bucket.mentioned;
    return {
      requirementId: req.id,
      requiredCount: bucket.required,
      preferredCount: bucket.preferred,
      mentionCount,
      requiredRate: sampleSize > 0 ? round1((bucket.required / sampleSize) * 100) : 0,
      preferredRate: sampleSize > 0 ? round1((bucket.preferred / sampleSize) * 100) : 0,
      mentionRate: sampleSize > 0 ? round1((mentionCount / sampleSize) * 100) : 0,
    } satisfies MarketRequirementStat;
  });
}

async function buildFreshSnapshot(params: {
  occupationId?: string;
  destinationId?: string;
  periodDays?: number;
  scopeJobs?: Job[] | Promise<Job[]>;
}): Promise<MarketRequirementSnapshot> {
  const periodDays = params.periodDays ?? DEFAULT_MARKET_PERIOD_DAYS;
  const { scopeJobs, ...scope } = params;
  const [scopeSample, requirements] = await Promise.all([
    scopeJobs ?? getRelevantJobsForScope({ ...scope, periodDays }),
    getCareerRequirementRepository().findAll({ status: "active" }),
  ]);
  // 표본 수(sampleSize)와 비율의 분모가 같도록 여기서도 id 중복을 뺀다(넘겨받은 scopeJobs 포함).
  const jobs = uniqueJobsById(scopeSample);
  const stats = await computeMarketRequirementStats(jobs, requirements);

  const now = new Date();
  const start = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);
  return {
    occupationId: params.occupationId,
    destinationId: params.destinationId,
    periodDays,
    periodStart: start.toISOString().slice(0, 10),
    periodEnd: now.toISOString().slice(0, 10),
    sampleSize: jobs.length,
    confidence: computeMarketConfidence(jobs.length),
    requirements: stats,
    isMockData: isUsingMockJobProvider(),
    calculatedAt: now.toISOString(),
  };
}

/**
 * Snapshot 캐시를 우선 사용하고, 없거나 오래됐거나 forceRecalculate면 새로 계산해 저장한다 (스펙 46/47번).
 * scopeJobs: 부르는 쪽이 같은 범위 공고를 이미 읽었으면(경력 갭 분석) 넘겨서 다시 읽지 않게 한다.
 * 기본 기간(periodDays 생략)으로 getRelevantJobsForScope 를 부른 결과여야 한다.
 */
export async function getOrComputeMarketSnapshot(params: {
  occupationId?: string;
  destinationId?: string;
  periodDays?: number;
  forceRecalculate?: boolean;
  scopeJobs?: Job[] | Promise<Job[]>;
}): Promise<MarketRequirementSnapshot> {
  const snapshotRepo = getMarketSnapshotRepository();

  if (!params.forceRecalculate) {
    const latest = await snapshotRepo.findLatest({ occupationId: params.occupationId, destinationId: params.destinationId });
    if (latest && Date.now() - new Date(latest.calculatedAt).getTime() < MARKET_SNAPSHOT_CACHE_TTL_MS) {
      return latest;
    }
  }

  const fresh = await buildFreshSnapshot(params);
  const saved = await snapshotRepo.create(fresh);
  return saved;
}

/** 관리자 "[시장 요구조건 다시 분석]" 액션 (스펙 47번). 캐시를 무시하고 항상 새로 계산한다. */
export async function recalculateMarketSnapshot(params: {
  occupationId?: string;
  destinationId?: string;
  periodDays?: number;
}): Promise<MarketRequirementSnapshot> {
  return getOrComputeMarketSnapshot({ ...params, forceRecalculate: true });
}
