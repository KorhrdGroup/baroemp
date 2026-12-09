import { test } from "node:test";
import assert from "node:assert/strict";
import {
  StaleDeactivationError,
  deactivatedBeforeError,
  deactivateStaleInBatches,
  isStatementTimeout,
  type StaleJobStore,
} from "./job-stale-deactivation";

interface FakeJob {
  id: string;
  source: string;
  active: boolean;
  fetchedAt: string;
}

/** 실제 쿼리와 같은 조건(게시 중 · fetched_at < before · >= from, fetched_at 오름차순)으로 흉내 낸다. */
function fakeStore(jobs: FakeJob[], hooks: { onDeactivate?: (ids: string[]) => void } = {}) {
  const calls = { list: 0, deactivate: [] as number[], froms: [] as (string | undefined)[] };
  const store: StaleJobStore = {
    async listStale({ externalSource, before, from, limit }) {
      calls.list += 1;
      calls.froms.push(from);
      return jobs
        .filter((j) => j.source === externalSource && j.active && j.fetchedAt < before && (!from || j.fetchedAt >= from))
        .sort((a, b) => (a.fetchedAt < b.fetchedAt ? -1 : a.fetchedAt > b.fetchedAt ? 1 : 0))
        .slice(0, limit)
        .map((j) => ({ id: j.id, fetchedAt: j.fetchedAt }));
    },
    async deactivate({ ids, before }) {
      hooks.onDeactivate?.(ids);
      calls.deactivate.push(ids.length);
      let n = 0;
      for (const j of jobs) {
        if (ids.includes(j.id) && j.active && j.fetchedAt < before) {
          j.active = false;
          n += 1;
        }
      }
      return n;
    },
  };
  return { store, calls };
}

function makeJobs(count: number, opts: { source?: string; fetchedAt?: (i: number) => string; active?: boolean } = {}): FakeJob[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${opts.source ?? "work24"}-${i}`,
    source: opts.source ?? "work24",
    active: opts.active ?? true,
    fetchedAt: opts.fetchedAt ? opts.fetchedAt(i) : `2026-12-01T00:00:${String(i % 60).padStart(2, "0")}.000Z`,
  }));
}

const BEFORE = "2026-12-08T00:00:00.000Z";

test("대상 전부를 작은 묶음으로 나눠 끈다 — 한 번에 BATCH 건을 넘지 않는다", async () => {
  const jobs = makeJobs(2350);
  const { store, calls } = fakeStore(jobs);
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, { pageSize: 1000, batchSize: 100 });
  assert.deepEqual(result, { deactivated: 2350, finished: true });
  assert.ok(calls.deactivate.every((n) => n <= 100));
  assert.equal(jobs.filter((j) => j.active).length, 0);
});

test("다른 출처 · 기준 시각 이후에 받은 공고 · 이미 꺼진 공고는 건드리지 않는다", async () => {
  const jobs = [
    ...makeJobs(5),
    ...makeJobs(3, { source: "ssis_welfare" }),
    ...makeJobs(4, { fetchedAt: () => "2026-12-08T01:00:00.000Z" }).map((j) => ({ ...j, id: `fresh-${j.id}` })),
    ...makeJobs(2, { active: false }).map((j) => ({ ...j, id: `old-${j.id}` })),
  ];
  const { store } = fakeStore(jobs);
  const result = await deactivateStaleInBatches(store, "work24", BEFORE);
  assert.equal(result.deactivated, 5);
  assert.equal(jobs.filter((j) => j.source === "ssis_welfare" && j.active).length, 3);
  assert.equal(jobs.filter((j) => j.id.startsWith("fresh-") && j.active).length, 4);
});

test("다음 쪽은 앞 쪽 마지막 fetched_at 부터 읽는다(꺼진 옛 공고를 다시 훑지 않게) — 같은 시각이 쪽 경계에 걸려도 빠짐없이", async () => {
  // 250건이 전부 같은 시각(배치 upsert 는 한 페이지가 같은 시각을 받는다)
  const jobs = makeJobs(250, { fetchedAt: () => "2026-12-01T00:00:00.000Z" });
  const { store, calls } = fakeStore(jobs);
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, { pageSize: 100, batchSize: 50 });
  assert.deepEqual(result, { deactivated: 250, finished: true });
  assert.equal(calls.froms[0], undefined);
  assert.equal(calls.froms[1], "2026-12-01T00:00:00.000Z");
});

test("시간 상한을 넘기면 멈추고 finished=false — 남은 건 다음 실행 몫", async () => {
  const jobs = makeJobs(3000);
  let clock = 0;
  const { store } = fakeStore(jobs, { onDeactivate: () => (clock += 1000) });
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, {
    now: () => clock,
    deadlineAt: 10_000,
    batchSize: 100,
    concurrency: 1,
  });
  assert.equal(result.finished, false);
  assert.equal(result.deactivated, 1000); // 10초 동안 1초짜리 묶음 10개
  assert.equal(jobs.filter((j) => j.active).length, 2000);

  // 다음 실행이 이어서 끈다
  const next = await deactivateStaleInBatches(store, "work24", BEFORE, { now: () => clock, deadlineAt: Infinity });
  assert.deepEqual(next, { deactivated: 2000, finished: true });
});

test("DB 시간 초과(57014)면 묶음을 반으로 쪼개 다시 한다", async () => {
  const jobs = makeJobs(200);
  const { store, calls } = fakeStore(jobs);
  const original = store.deactivate;
  store.deactivate = async (params) => {
    if (params.ids.length > 50) throw new Error("[JobRepository.deactivateStale] Supabase 작업 실패: canceling statement due to statement timeout | 57014");
    return original(params);
  };
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, { batchSize: 100, concurrency: 1 });
  assert.deepEqual(result, { deactivated: 200, finished: true });
  assert.ok(calls.deactivate.every((n) => n <= 50));
});

test("시간 초과가 아닌 오류, 바닥 크기에서도 시간 초과면 그대로 던진다", async () => {
  const { store } = fakeStore(makeJobs(10));
  store.deactivate = async () => {
    throw new Error("permission denied");
  };
  await assert.rejects(deactivateStaleInBatches(store, "work24", BEFORE), /permission denied/);

  const { store: store2 } = fakeStore(makeJobs(10));
  store2.deactivate = async () => {
    throw new Error("canceling statement due to statement timeout");
  };
  await assert.rejects(deactivateStaleInBatches(store2, "work24", BEFORE, { batchSize: 10 }), /statement timeout/);
});

test("한 쪽을 끄려 했는데 0건이면(이상 상태) 같은 쪽을 맴돌지 않고 멈춘다", async () => {
  const { store, calls } = fakeStore(makeJobs(1000));
  store.deactivate = async () => 0;
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, { pageSize: 1000 });
  assert.deepEqual(result, { deactivated: 0, finished: false });
  assert.equal(calls.list, 1);
});

test("대상이 없으면 바로 끝", async () => {
  const { store, calls } = fakeStore([]);
  assert.deepEqual(await deactivateStaleInBatches(store, "work24", BEFORE), { deactivated: 0, finished: true });
  assert.equal(calls.deactivate.length, 0);
});

test("시간 초과 판별 — statement timeout(57014) · lock timeout(55P03)", () => {
  assert.equal(isStatementTimeout(new Error("canceling statement due to statement timeout | 57014")), true);
  assert.equal(isStatementTimeout("57014"), true);
  assert.equal(isStatementTimeout(new Error("[JobRepository.deactivateStale] Supabase 작업 실패: canceling statement due to lock timeout | 55P03")), true);
  assert.equal(isStatementTimeout("55P03"), true);
  assert.equal(isStatementTimeout(new Error("fetch failed")), false);
  assert.equal(isStatementTimeout(new Error("Connect Timeout Error")), false);
});

test("lock timeout(55P03)도 묶음을 쪼개 다시 한다", async () => {
  const jobs = makeJobs(200);
  const { store } = fakeStore(jobs);
  const original = store.deactivate;
  store.deactivate = async (params) => {
    if (params.ids.length > 50) throw new Error("canceling statement due to lock timeout | 55P03");
    return original(params);
  };
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, { batchSize: 100, concurrency: 1 });
  assert.deepEqual(result, { deactivated: 200, finished: true });
});

test("도중에 실패하면 그때까지 실제로 끈 건수를 실은 오류를 던진다(같이 보낸 옆 묶음 몫까지, 메시지는 원래 그대로)", async () => {
  const jobs = makeJobs(1000);
  const { store } = fakeStore(jobs);
  const original = store.deactivate;
  let call = 0;
  store.deactivate = async (params) => {
    call += 1;
    // 둘째 그룹(묶음 5~8)의 첫 묶음만 실패, 나머지 셋은 성공
    if (call === 5) throw new Error("permission denied");
    return original(params);
  };
  const error = await deactivateStaleInBatches(store, "work24", BEFORE, { batchSize: 100, concurrency: 4 }).then(
    () => assert.fail("던져야 한다"),
    (e: unknown) => e,
  );
  assert.ok(error instanceof StaleDeactivationError);
  assert.equal(error.message, "permission denied");
  assert.equal(error.deactivated, 700);
  assert.equal(deactivatedBeforeError(error), 700);
  assert.equal(jobs.filter((j) => !j.active).length, 700);
});

test("목록 읽기 실패도 앞 쪽에서 끈 건수를 싣는다", async () => {
  const jobs = makeJobs(250);
  const { store } = fakeStore(jobs);
  const originalList = store.listStale;
  let lists = 0;
  store.listStale = async (params) => {
    lists += 1;
    if (lists === 2) throw new Error("fetch failed");
    return originalList(params);
  };
  await assert.rejects(
    deactivateStaleInBatches(store, "work24", BEFORE, { pageSize: 100, batchSize: 50 }),
    (e: unknown) => deactivatedBeforeError(e) === 100 && /fetch failed/.test((e as Error).message),
  );
});

test("deactivatedBeforeError: 다른 오류는 0", () => {
  assert.equal(deactivatedBeforeError(new Error("x")), 0);
  assert.equal(deactivatedBeforeError(null), 0);
  assert.equal(deactivatedBeforeError({ deactivated: "3" }), 0);
});

test("deadlineAt 이 NaN 이면 상한이 사라지지 않고 기본 시간으로", async () => {
  let clock = 0;
  const { store } = fakeStore(makeJobs(3000), { onDeactivate: () => (clock += 60_000) });
  const result = await deactivateStaleInBatches(store, "work24", BEFORE, {
    now: () => clock,
    deadlineAt: NaN,
    batchSize: 100,
    concurrency: 1,
  });
  assert.equal(result.finished, false);
  assert.equal(result.deactivated, 200); // 기본 120초 = 60초짜리 묶음 2개
});
