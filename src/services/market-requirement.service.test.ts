import { test } from "node:test";
import assert from "node:assert/strict";
import type { EmploymentDestination, Job } from "@/types";

import * as repos from "@/lib/repositories";
import * as market from "./market-requirement.service";
import * as classifier from "./job-destination-classifier.service";
import { MARKET_SAMPLE_MAX_JOBS } from "@/lib/career-gap/config";

// 가짜(메모리) 저장소로만 돈다 — 운영 DB 에 닿지 않게 모드를 고정한다(저장소는 처음 부를 때 모드를 본다).
process.env.DATA_SOURCE_MODE = "mock";

// 경력 갭 엔진은 "server-only" 를 불러 Node 테스트에서 바로 못 연다. 그 표시 모듈만 빈 것으로 바꿔 끼우고 연다.
require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const engine = require("./career-gap-engine.service") as typeof import("./career-gap-engine.service");

type SampleParams = { jobCategory: string; postedSince: string; limit: number };

/** findMarketSample 부르는 횟수 · 인자를 센다. 끝나면 되돌린다. */
function spySample() {
  const jobRepo = repos.getJobRepository();
  const original = jobRepo.findMarketSample;
  const calls: SampleParams[] = [];
  jobRepo.findMarketSample = async (params) => {
    calls.push(params);
    return original.call(jobRepo, params);
  };
  return { calls, restore: () => (jobRepo.findMarketSample = original) };
}

test("관련 공고는 직종 코드 · 기간 · 상한을 실어 DB 에서 골라 읽는다", async () => {
  const spy = spySample();
  try {
    const jobs = await market.getRelevantJobsForScope({ occupationId: "occ-care-worker", periodDays: 30 });
    assert.equal(spy.calls.length, 1);
    assert.equal(spy.calls[0].jobCategory, "care_worker");
    assert.equal(spy.calls[0].limit, MARKET_SAMPLE_MAX_JOBS);
    const since = new Date(spy.calls[0].postedSince).getTime();
    assert.ok(Math.abs(Date.now() - 30 * 86_400_000 - since) < 60_000);
    assert.ok(jobs.length > 0 && jobs.every((j) => j.jobCategory === "care_worker"));
  } finally {
    spy.restore();
  }
});

test("직종이 없는 occupation 은 공고를 읽지 않는다", async () => {
  const spy = spySample();
  try {
    assert.deepEqual(await market.getRelevantJobsForScope({ occupationId: "no-such" }), []);
    assert.deepEqual(await market.getRelevantJobsForScope({}), []);
    assert.equal(spy.calls.length, 0);
  } finally {
    spy.restore();
  }
});

test("넘겨받은 공고(scopeJobs)가 있으면 시장 통계를 새로 계산할 때 다시 읽지 않는다", async () => {
  const spy = spySample();
  try {
    const scopeJobs = await repos.getJobRepository().findAll({ jobCategory: "social_worker" } as never);
    spy.calls.length = 0;
    const snapshot = await market.getOrComputeMarketSnapshot({
      occupationId: "occ-social-worker",
      forceRecalculate: true,
      scopeJobs: Promise.resolve(scopeJobs),
    });
    assert.equal(spy.calls.length, 0);
    assert.equal(snapshot.sampleSize, scopeJobs.length);
  } finally {
    spy.restore();
  }
});

test("경력 갭 분석 1번에 범위 공고는 1번만 읽는다(통계 캐시가 없을 때도)", async () => {
  const spy = spySample();
  try {
    // 캐시를 피하려고 아직 통계가 없는 occupation 으로 돌린다.
    const result = await engine.runCareerGapAnalysis({ userId: "user-1001", occupationId: "occ-visiting-social-worker" });
    assert.equal(spy.calls.length, 1);
    assert.ok(result.marketSampleSize >= 0);
  } finally {
    spy.restore();
  }
});

test("취업처 거르기: 저장된 취업처가 우선, 없으면 키워드 분류", () => {
  const dest = (id: string, keywords: string[], orderIndex: number) =>
    ({ id, classifierKeywords: keywords, orderIndex }) as unknown as EmploymentDestination;
  const destinations = [dest("home", ["재가"], 1), dest("facility", ["요양원"], 2)];
  const job = (id: string, title: string, employmentDestinationId?: string) =>
    ({ id, title, companyName: "", description: "", employmentDestinationId }) as unknown as Job;
  const jobs = [job("1", "재가센터 모집"), job("2", "요양원 모집"), job("3", "재가 모집", "facility"), job("4", "아무 공고")];
  assert.deepEqual(market.filterJobsForDestination(jobs, "facility", destinations).map((j) => j.id), ["2", "3"]);
  assert.deepEqual(market.filterJobsForDestination(jobs, "home", destinations).map((j) => j.id), ["1"]);
});

test("직업 분류 배치는 게시 중 공고를 쪽 단위(afterId)로 읽는다", async () => {
  const jobRepo = repos.getJobRepository();
  const occRepo = repos.getOccupationRepository();
  const destRepo = repos.getEmploymentDestinationRepository();
  const originals = {
    page: jobRepo.findActivePageByCategory,
    update: jobRepo.update,
    occ: occRepo.findById,
    dest: destRepo.findAll,
  };
  const pageCalls: { afterId?: string; limit: number }[] = [];
  const all = Array.from({ length: 1200 }, (_, i) => ({
    id: `job-${String(i).padStart(5, "0")}`,
    title: i % 2 === 0 ? "요양원 요양보호사" : "일반 공고",
    companyName: "",
    description: "",
  })) as unknown as Job[];
  const updated: string[] = [];
  try {
    occRepo.findById = async () => ({ id: "occ-x", jobCategoryCode: "550102" }) as never;
    destRepo.findAll = async () => [{ id: "facility", classifierKeywords: ["요양원"], orderIndex: 1 }] as never;
    jobRepo.findActivePageByCategory = async ({ afterId, limit }) => {
      pageCalls.push({ afterId, limit });
      const start = afterId ? all.findIndex((j) => j.id === afterId) + 1 : 0;
      return all.slice(start, start + limit);
    };
    jobRepo.update = async (id) => {
      updated.push(id);
      return null;
    };
    const result = await classifier.classifyJobsForOccupation("occ-x");
    assert.deepEqual(result, { scanned: 1200, classified: 600 });
    assert.deepEqual(pageCalls.map((c) => c.afterId), [undefined, "job-00499", "job-00999"]);
    assert.ok(pageCalls.every((c) => c.limit <= 1000));
    assert.equal(updated.length, 600);
  } finally {
    jobRepo.findActivePageByCategory = originals.page;
    jobRepo.update = originals.update;
    occRepo.findById = originals.occ;
    destRepo.findAll = originals.dest;
  }
});

test("표본은 id 로 중복을 뺀다(게시 중 · 마감을 나눠 읽는 사이 마감된 공고가 두 번 잡혀도)", async () => {
  const jobRepo = repos.getJobRepository();
  const original = jobRepo.findMarketSample;
  const job = (id: string) => ({ id, title: id, companyName: "", description: "", jobCategory: "care_worker" }) as unknown as Job;
  jobRepo.findMarketSample = async () => [job("a"), job("b"), job("a"), job("c"), job("b")];
  try {
    const jobs = await market.getRelevantJobsForScope({ occupationId: "occ-care-worker" });
    assert.deepEqual(jobs.map((j) => j.id), ["a", "b", "c"]);
  } finally {
    jobRepo.findMarketSample = original;
  }
  assert.deepEqual(market.uniqueJobsById([job("x"), job("x")]).map((j) => j.id), ["x"]);
});

test("job_requirements 저장이 실패해도(동시 쓰기 23505 등) 통계는 끝까지 계산하고, 표본 중복은 분모에서 뺀다", async () => {
  const requirements = await repos.getCareerRequirementRepository().findAll({ status: "active" });
  const jobs = (await repos.getJobRepository().findAll()).slice(0, 3);
  assert.equal(jobs.length, 3);
  const [a, b, c] = jobs;

  const reqRepo = repos.getJobRequirementRepository();
  const original = reqRepo.replaceForJob;
  const persisted: string[] = [];
  reqRepo.replaceForJob = async (jobId) => {
    persisted.push(jobId);
    if (jobId === b.id) throw new Error("duplicate key value violates unique constraint | 23505");
    return [];
  };
  const errors: unknown[][] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    const withDup = await market.computeMarketRequirementStats([a, b, a, c], requirements);
    assert.deepEqual([...persisted].sort(), [a.id, b.id, c.id].sort());
    assert.equal(errors.length, 1);
    assert.match(String(errors[0][0]), /저장 실패 1\/3건/);

    const plain = await market.computeMarketRequirementStats([a, b, c], requirements, { persist: false });
    assert.deepEqual(withDup, plain);
  } finally {
    reqRepo.replaceForJob = original;
    console.error = originalError;
  }
});

test("경력 갭 결과에 지원 가능 공고를 센 표본 수(eligibleSampleSize)와 표본 기준 표시(analysisVersion 2)가 실린다", async () => {
  const result = await engine.runCareerGapAnalysis({ userId: "user-1001", occupationId: "occ-care-worker" });
  const scope = await market.getRelevantJobsForScope({ occupationId: "occ-care-worker" });
  assert.equal(result.eligibleSampleSize, scope.length);
  assert.ok((result.eligibleSampleSize ?? 0) <= MARKET_SAMPLE_MAX_JOBS);

  const summaries = await engine.listCareerGapSummariesForUser("user-1001", 1);
  assert.equal(summaries[0].id, result.analysisId);
  assert.equal(summaries[0].eligibleSampleCap, MARKET_SAMPLE_MAX_JOBS);

  // 저장된 결과를 다시 볼 때는 그때 표본 수를 모르므로 비운다(화면은 예전 문구)
  const reread = await engine.getCareerGapResult(result.analysisId);
  assert.equal(reread?.eligibleSampleSize, undefined);
});

test("옛 분석(analysis_version 1)은 CRM 요약에 표본 상한이 없다(예전 문구)", async () => {
  const repo = repos.getCareerGapRepository();
  const { analysis } = await repo.createAnalysis(
    {
      userId: "user-old-version",
      occupationId: "occ-care-worker",
      marketSampleSize: 32000,
      confidence: "HIGH",
      readinessScore: 50,
      currentEligibleJobCount: 1200,
    },
    [],
  );
  const summaries = await engine.listCareerGapSummariesForUser("user-old-version", 1);
  assert.equal(summaries[0].id, analysis.id);
  assert.equal(summaries[0].eligibleSampleCap, undefined);
});
