import { test } from "node:test";
import assert from "node:assert/strict";

// 가짜(메모리) 저장소 · 예시 공고(mock provider)로만 돈다 — 운영 DB · 고용24 · 운영자 문자에 닿지 않게.
process.env.DATA_SOURCE_MODE = "mock";
process.env.JOB_PROVIDER = "mock";
delete process.env.WORK24_API_KEY;
delete process.env.OPS_ALERT_PHONE;

import * as repos from "@/lib/repositories";
import type { JobSyncRun } from "@/types";
import { StaleDeactivationError } from "@/lib/repositories/supabase/job-stale-deactivation";
import { DEACTIVATE_CAPPED_NOTE, DEACTIVATE_DONE_NOTE, classifySyncFailure } from "@/lib/sync/sync-failure";
import {
  DEACTIVATE_HARD_LIMIT_MS,
  deactivateDeadline,
  deactivateDeadlineMs,
  syncJobsFromProvider,
} from "./job-sync.service";

test("끝난 공고 끄기 상한: 실행 시작 + 240초, 목록 받기가 길었어도 최소 20초는 준다", () => {
  assert.equal(deactivateDeadline(0, 100_000, 240_000), 240_000);
  assert.equal(deactivateDeadline(0, 230_000, 240_000), 250_000);
  assert.equal(deactivateDeadline(1_000, 1_000, 240_000), 241_000);
});

test("끄기 상한은 어떤 경우에도 시작 + 290초를 넘지 않는다(최소 창 · 큰 환경변수 값)", () => {
  assert.equal(DEACTIVATE_HARD_LIMIT_MS, 290_000);
  assert.equal(deactivateDeadline(0, 285_000, 240_000), 290_000);
  assert.equal(deactivateDeadline(0, 10_000, 999_999), 290_000);
  assert.equal(deactivateDeadline(5_000, 400_000, 240_000), 295_000);
});

test("JOB_SYNC_DEACTIVATE_DEADLINE_MS 가 숫자가 아니면 기본 240초", () => {
  assert.equal(deactivateDeadlineMs(undefined), 240_000);
  assert.equal(deactivateDeadlineMs(""), 240_000);
  assert.equal(deactivateDeadlineMs("  "), 240_000);
  assert.equal(deactivateDeadlineMs("abc"), 240_000);
  assert.equal(deactivateDeadlineMs("-5"), 240_000);
  assert.equal(deactivateDeadlineMs("0"), 240_000);
  assert.equal(deactivateDeadlineMs("100000"), 100_000);
  // 잘못된 값이어도 마감이 NaN 이 되지 않는다
  assert.ok(Number.isFinite(deactivateDeadline(0, 0, deactivateDeadlineMs("abc"))));
});

type DeactivateFn = repos.JobRepository["deactivateStale"];

/** deactivateStale 를 바꿔 끼우고 동기화 1번 → 그 실행 기록. */
async function runWith(fake: DeactivateFn, options: Parameters<typeof syncJobsFromProvider>[0] = {}) {
  const jobRepo = repos.getJobRepository();
  const runRepo = repos.getJobSyncRunRepository();
  const original = jobRepo.deactivateStale;
  const originalUpdate = runRepo.update;
  const calls: Parameters<DeactivateFn>[] = [];
  const last: { run: JobSyncRun | null } = { run: null };
  jobRepo.deactivateStale = async (...args) => {
    calls.push(args);
    return fake(...args);
  };
  // 같은 밀리초에 여러 실행이 생기면 findAll 차례가 흔들린다 — 이 실행의 마지막 기록을 직접 잡는다.
  runRepo.update = async (id, input) => (last.run = await originalUpdate.call(runRepo, id, input));
  try {
    const summary = await syncJobsFromProvider({ maxPages: 50, pageSize: 100, triggeredBy: "test", ...options });
    assert.ok(last.run, "실행 기록이 남아야 한다");
    return { summary, run: last.run, calls };
  } finally {
    jobRepo.deactivateStale = original;
    runRepo.update = originalUpdate;
  }
}

test("끝까지 받고 끄기를 다 마치면 끈 건수가 0이어도 '끄기 완료' 표시를 성공 기록에 남긴다", async () => {
  const { summary, run } = await runWith(async () => ({ deactivated: 0, finished: true }));
  assert.equal(summary.reachedEnd, true);
  assert.equal(run.status, "success");
  assert.equal(run.deactivatedCount, 0);
  assert.equal(run.errorMessage, DEACTIVATE_DONE_NOTE);
});

test("끄기가 시간 상한에서 멈추면 '끄기 상한에서 멈춤' 표시", async () => {
  const { run } = await runWith(async () => ({ deactivated: 1234, finished: false }));
  assert.equal(run.status, "success");
  assert.equal(run.deactivatedCount, 1234);
  assert.equal(run.errorMessage, DEACTIVATE_CAPPED_NOTE);
});

test("끄기 도중 실패하면 앞 묶음에서 실제로 끈 건수를 실패 기록 · 반환값 · 오류 문구에 남긴다", async () => {
  const { summary, run } = await runWith(async () => {
    throw new StaleDeactivationError(new Error("canceling statement due to statement timeout | 57014"), 37);
  });
  assert.equal(run.status, "failed");
  assert.equal(run.deactivatedCount, 37);
  assert.equal(summary.deactivatedCount, 37);
  assert.match(run.errorMessage ?? "", /statement timeout/);
  assert.match(run.errorMessage ?? "", /앞 묶음에서 37건은 껐음/);
  // 덧붙인 문구가 실패 이유 분류를 바꾸지 않는다
  assert.equal(classifySyncFailure(run.errorMessage).kind, "db_timeout");
});

test("끄기 전 단계 실패는 끈 건수 0", async () => {
  const jobRepo = repos.getJobRepository();
  const original = jobRepo.upsertExternalMany;
  jobRepo.upsertExternalMany = async () => {
    throw Object.assign(new Error("boom"), { deactivated: 99 });
  };
  try {
    const { run, calls } = await runWith(async () => ({ deactivated: 5, finished: true }));
    assert.equal(calls.length, 0);
    assert.equal(run.status, "failed");
    assert.equal(run.deactivatedCount, 0);
    assert.equal(run.errorMessage, "boom");
  } finally {
    jobRepo.upsertExternalMany = original;
  }
});

test("deactivateDeadlineAt 를 주면(로컬 전량 스크립트: Infinity) 그대로 넘긴다, 안 주면 크론 상한", async () => {
  const local = await runWith(async () => ({ deactivated: 0, finished: true }), { deactivateDeadlineAt: Infinity });
  assert.equal(local.calls[0][2]?.deadlineAt, Infinity);

  const before = Date.now();
  const cron = await runWith(async () => ({ deactivated: 0, finished: true }));
  const deadlineAt = cron.calls[0][2]?.deadlineAt ?? NaN;
  assert.ok(deadlineAt >= before + 20_000 && deadlineAt <= Date.now() + DEACTIVATE_HARD_LIMIT_MS);
});

test("목록 받기 시간 예산이 지나면 첫 회차만 받고 멈춘 쪽 번호를 돌려준다(끄기는 하지 않는다)", async () => {
  const { summary, run, calls } = await runWith(async () => ({ deactivated: 0, finished: true }), {
    pageSize: 1,
    fetchDeadlineAt: Date.now() - 1,
  });
  // 동시 5쪽이 한 회차 — 1~5쪽을 받고 6쪽에서 멈춘다
  assert.equal(summary.fetchedCount, 5);
  assert.equal(summary.nextStartPage, 6);
  assert.equal(summary.reachedEnd, false);
  assert.equal(calls.length, 0);
  assert.equal(run.status, "success");
  assert.match(run.errorMessage ?? "", /6쪽부터/);
});

test("시간 예산이 남아 있으면 끝까지 받고 nextStartPage 는 없다", async () => {
  const { summary } = await runWith(async () => ({ deactivated: 0, finished: true }), {
    fetchDeadlineAt: Date.now() + 60_000,
  });
  assert.equal(summary.reachedEnd, true);
  assert.equal(summary.nextStartPage, undefined);
});
