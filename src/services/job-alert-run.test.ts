import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acquireJobAlertRunLock,
  indexDeliveredLogs,
  isMissingTableError,
  JOB_ALERT_DUPLICATE_REASON,
  JOB_ALERT_LOCK_STALE_MS,
  pickJob,
  readAllJobAlertRows,
  runJobAlertLoop,
  type JobAlertLockStore,
  type JobAlertJob,
  type JobAlertLogInput,
  type JobAlertRunDeps,
  type JobAlertSendOutcome,
  type JobAlertTarget,
} from "./job-alert-run";

const TODAY = "2026-12-09";

function job(id: string, extra: Partial<JobAlertJob> = {}): JobAlertJob {
  return {
    id,
    title: `공고 ${id}`,
    company_name: "기관",
    region: "seoul",
    region_sigungu: null,
    job_category: "550101",
    apply_deadline: null,
    created_at: "2026-12-09T00:00:00Z",
    ...extra,
  };
}

function target(userId: string, extra: Partial<JobAlertTarget> = {}): JobAlertTarget {
  return { userId, region: "seoul", regionSigungu: null, categoryPatterns: [], lastSentAt: null, ...extra };
}

/** 가짜 저장소: 기록 줄을 메모리에 쌓고, 실패를 골라 넣을 수 있다. */
function fakeDeps(over: Partial<JobAlertRunDeps> & { failClaimFor?: Set<string>; failFinish?: boolean; sendResult?: (phone: string) => JobAlertSendOutcome } = {}) {
  const rows = new Map<string, JobAlertLogInput>();
  const order: string[] = [];
  const sentTo: string[] = [];
  const ops: string[] = [];
  const marked: string[] = [];
  let seq = 0;
  const deps: JobAlertRunDeps = {
    targets: [],
    profiles: new Map(),
    deliveredJobsByUser: new Map(),
    handledToday: new Set(),
    today: TODAY,
    normalizePhone: (raw) => (raw ? raw.replace(/\D/g, "") : null),
    jobsFor: async () => [job("j1"), job("j2")],
    buildPayload: (pick, memberName) => ({ jobId: pick.id, memberName }),
    send: async (phone) => {
      sentTo.push(phone);
      order.push(`send:${phone}`);
      return over.sendResult ? over.sendResult(phone) : { channel: "aligo_alimtalk", templateCode: "UL_0316", ok: true };
    },
    claim: async (row) => {
      order.push(`claim:${row.user_id}`);
      if (over.failClaimFor?.has(row.user_id)) return { error: "db down" };
      const id = `log${++seq}`;
      rows.set(id, { ...row });
      return { id };
    },
    finish: async (id, patch) => {
      order.push(`finish:${id}`);
      if (over.failFinish) return { error: "db down" };
      rows.set(id, { ...rows.get(id)!, ...patch });
      return {};
    },
    logSkip: async (row) => {
      rows.set(`skip${++seq}`, row);
      return {};
    },
    markSent: async (userId) => {
      marked.push(userId);
      return {};
    },
    notifyOps: async (key) => {
      ops.push(key);
    },
    now: () => 0,
    ...over,
  };
  return { deps, rows, order, sentTo, ops, marked };
}

test("보내기 전에 sending 줄을 먼저 남기고, 보낸 뒤 sent 로 바꾼다", async () => {
  const { deps, rows, order, marked } = fakeDeps({
    targets: [target("u1")],
    profiles: new Map([["u1", { name: "가", phone: "010-1111-2222" }]]),
  });
  const s = await runJobAlertLoop(deps);
  assert.deepEqual(order, ["claim:u1", "send:01011112222", "finish:log1"]);
  assert.equal(rows.get("log1")?.status, "sent");
  assert.equal(rows.get("log1")?.job_id, "j1");
  assert.deepEqual(marked, ["u1"]);
  assert.equal(s.sent, 1);
  assert.equal(s.logErrors, 0);
});

test("발송 전 기록을 못 남기면 그 회원에게는 보내지 않는다 · 3번 연달아면 멈추고 운영 알림", async () => {
  const users = ["u1", "u2", "u3", "u4"];
  const { deps, sentTo, ops } = fakeDeps({
    targets: users.map((u) => target(u)),
    profiles: new Map(users.map((u, i) => [u, { name: u, phone: `0101111000${i}` }])),
    failClaimFor: new Set(users),
  });
  const s = await runJobAlertLoop(deps);
  assert.deepEqual(sentTo, []);
  assert.equal(s.failed, 3);
  assert.equal(s.remaining, 1);
  assert.match(s.aborted ?? "", /기록/);
  assert.deepEqual(ops, ["job-alert-aborted"]);
});

test("결과 기록이 실패하면 더 보내지 않고 멈춘다(줄은 sending 으로 남아 중복을 막는다)", async () => {
  const { deps, sentTo, rows, ops } = fakeDeps({
    targets: [target("u1"), target("u2")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
    ]),
    failFinish: true,
  });
  const s = await runJobAlertLoop(deps);
  assert.deepEqual(sentTo, ["01011112222"]);
  assert.equal(rows.get("log1")?.status, "sending");
  assert.equal(s.remaining, 1);
  assert.deepEqual(ops, ["job-alert-aborted"]);
});

test("오늘 이미 보냈(거나 보내던) 회원은 다시 돌려도 건너뛴다 — 끊긴 뒤 이어서 보내기", async () => {
  const { deps, sentTo } = fakeDeps({
    targets: [target("u1"), target("u2", { lastSentAt: "2026-12-09T01:00:00Z" }), target("u3")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
      ["u3", { name: "다", phone: "01055556666" }],
    ]),
    handledToday: new Set(["u1"]),
  });
  const s = await runJobAlertLoop(deps);
  assert.deepEqual(sentTo, ["01055556666"]);
  assert.equal(s.alreadyDone, 2);
});

test("어제(한국 날짜) 보낸 회원은 오늘 다시 받는다 — UTC 날짜로 자르지 않는다", async () => {
  // 2026-12-08T16:00Z = 한국 12/9 01:00 → 오늘 보낸 것
  // 2026-12-08T14:00Z = 한국 12/8 23:00 → 어제
  const { deps, sentTo } = fakeDeps({
    targets: [target("u1", { lastSentAt: "2026-12-08T16:00:00Z" }), target("u2", { lastSentAt: "2026-12-08T14:00:00Z" })],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
    ]),
  });
  await runJobAlertLoop(deps);
  assert.deepEqual(sentTo, ["01033334444"]);
});

test("시간 예산이 다 되면 새 회원을 시작하지 않고 남은 수를 알린다", async () => {
  let t = 0;
  const { deps, sentTo, ops } = fakeDeps({
    targets: [target("u1"), target("u2"), target("u3")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
      ["u3", { name: "다", phone: "01055556666" }],
    ]),
    now: () => t,
    send: async (phone) => {
      sentTo.push(phone);
      t += 100;
      return { channel: "aligo_alimtalk", templateCode: "UL_0316", ok: true };
    },
  });
  const s = await runJobAlertLoop(deps, { deadline: 150 });
  assert.equal(sentTo.length, 2);
  assert.equal(s.stoppedEarly, true);
  assert.equal(s.remaining, 1);
  assert.deepEqual(ops, ["job-alert-timeout"]);
});

test("알리고 응답이 없으면(접수 여부 모름) unknown 으로 남긴다", async () => {
  const { deps, rows, marked } = fakeDeps({
    targets: [target("u1")],
    profiles: new Map([["u1", { name: "가", phone: "01011112222" }]]),
    sendResult: () => ({ channel: "aligo_alimtalk", templateCode: "UL_0316", ok: false, uncertain: true, error: "시간 초과" }),
  });
  const s = await runJobAlertLoop(deps);
  assert.equal(rows.get("log1")?.status, "unknown");
  assert.equal(s.failed, 1);
  assert.deepEqual(marked, []);
});

test("이미 보낸 공고는 고르지 않고, 연락처 · 공고가 없으면 건너뜀으로 남긴다", async () => {
  const { deps, rows, sentTo } = fakeDeps({
    targets: [target("u1"), target("u2"), target("u3")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: null }],
      ["u3", { name: "다", phone: "01055556666" }],
    ]),
    deliveredJobsByUser: new Map([
      ["u1", new Set(["j1"])],
      ["u3", new Set(["j1", "j2"])],
    ]),
  });
  const s = await runJobAlertLoop(deps);
  assert.deepEqual(sentTo, ["01011112222"]);
  assert.equal(rows.get("log1")?.job_id, "j2");
  assert.equal(s.skipped, 2);
  const reasons = [...rows.values()].filter((r) => r.status === "skipped").map((r) => r.reason);
  assert.deepEqual(reasons, ["연락처 없음", "조건에 맞는 신규 공고 없음"]);
});

test("미리보기(dryRun)는 아무것도 쓰거나 보내지 않는다", async () => {
  const { deps, rows, sentTo, ops } = fakeDeps({
    targets: [target("u1"), target("u2")],
    profiles: new Map([["u1", { name: "가", phone: "01011112222" }]]),
  });
  const s = await runJobAlertLoop(deps, { dryRun: true });
  assert.equal(s.sent, 1);
  assert.equal(s.skipped, 1);
  assert.equal(rows.size, 0);
  assert.deepEqual(sentTo, []);
  assert.deepEqual(ops, []);
});

test("시군구가 맞는 공고를 먼저 고른다", () => {
  const pool = [job("a", { region_sigungu: "강남구" }), job("b", { region_sigungu: "송파구" })];
  assert.equal(pickJob(pool, "송파구")?.id, "b");
  assert.equal(pickJob(pool, "마포구")?.id, "a");
  assert.equal(pickJob([], null), undefined);
});

test("기록 색인: sent · sending · unknown 만 '보냄'으로, 오늘(한국 날짜) 줄은 오늘 처리로", () => {
  const { deliveredJobsByUser, handledToday } = indexDeliveredLogs(
    [
      { user_id: "u1", job_id: "j1", status: "sent", created_at: "2026-12-08T01:00:00Z" },
      { user_id: "u1", job_id: "j9", status: "failed", created_at: "2026-12-09T01:00:00Z" },
      { user_id: "u2", job_id: "j2", status: "sending", created_at: "2026-12-08T16:30:00Z" },
      { user_id: "u3", job_id: "j3", status: "unknown", created_at: "2026-12-08T10:00:00Z" },
    ],
    TODAY,
  );
  assert.deepEqual([...(deliveredJobsByUser.get("u1") ?? [])], ["j1"]);
  assert.ok(deliveredJobsByUser.get("u3")?.has("j3"));
  assert.deepEqual([...handledToday], ["u2"]);
});

test("readAllJobAlertRows: 1,000줄이 넘어도 끝까지 읽고, 오류면 던지고, 상한을 넘으면 던진다(일부만 읽고 보내지 않게)", async () => {
  const data = Array.from({ length: 2345 }, (_, i) => i);
  const calls: [number, number][] = [];
  const all = await readAllJobAlertRows("t", async (from: number, to: number) => {
    calls.push([from, to]);
    return { data: data.slice(from, to + 1), error: null };
  });
  assert.equal(all.length, 2345);
  assert.deepEqual(calls, [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
  await assert.rejects(
    readAllJobAlertRows("t", async () => ({ data: null, error: { message: "boom" } })),
    /boom/,
  );
  await assert.rejects(
    readAllJobAlertRows("job-alert.logs", async (from: number, to: number) => ({ data: data.slice(from, to + 1), error: null }), 2000),
    /상한 2,000건에서 잘림/,
  );
});

test("결과 기록이 sent 유니크(23505)에 걸리면 멈추지 않고 그 줄을 skipped(중복)로 바꾸고 계속한다", async () => {
  let finishCalls = 0;
  const { deps, rows, sentTo, ops, marked } = fakeDeps({
    targets: [target("u1"), target("u2")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
    ]),
  });
  const realFinish = deps.finish;
  deps.finish = async (id, patch) => {
    finishCalls += 1;
    // u1 의 첫 결과 기록(sent)만 유니크 위반 — 다른 실행이 같은 공고를 먼저 보냈다
    if (id === "log1" && patch.status === "sent") return { error: "duplicate key", code: "23505" };
    return realFinish(id, patch);
  };
  const s = await runJobAlertLoop(deps);
  assert.deepEqual(sentTo, ["01011112222", "01033334444"]);
  assert.equal(rows.get("log1")?.status, "skipped");
  assert.equal(rows.get("log1")?.reason, JOB_ALERT_DUPLICATE_REASON);
  assert.equal(rows.get("log2")?.status, "sent");
  assert.equal(finishCalls, 3);
  assert.equal(s.duplicates, 1);
  assert.equal(s.sent, 1);
  assert.equal(s.aborted, undefined);
  assert.deepEqual(marked, ["u2"]);
  assert.deepEqual(ops, ["job-alert-duplicates"]);
});

test("중복 건너뜀으로 바꾸는 기록까지 실패하면 멈춘다", async () => {
  const { deps, ops } = fakeDeps({
    targets: [target("u1"), target("u2")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
    ]),
  });
  deps.finish = async (_id, patch) => (patch.status === "sent" ? { error: "duplicate key", code: "23505" } : { error: "db down" });
  const s = await runJobAlertLoop(deps);
  assert.match(s.aborted ?? "", /db down/);
  assert.equal(s.remaining, 1);
  assert.ok(ops.includes("job-alert-aborted"));
});

test("알리고 접수 여부 모름이 연달아 3번이면 멈추고 운영 알림 · 중간에 성공하면 다시 센다", async () => {
  const users = ["u1", "u2", "u3", "u4", "u5", "u6"];
  const outcomes = [true, false, true, true, true, true]; // u1 모름, u2 성공, u3~u5 모름 3번 → 멈춤
  let n = 0;
  const { deps, sentTo, ops } = fakeDeps({
    targets: users.map((u) => target(u)),
    profiles: new Map(users.map((u, i) => [u, { name: u, phone: `0101111000${i}` }])),
    sendResult: () => {
      const uncertain = outcomes[n++];
      return uncertain
        ? { channel: "aligo_alimtalk", templateCode: "UL_0316", ok: false, uncertain: true, error: "중계기 오류 · 접수 여부 모름" }
        : { channel: "aligo_alimtalk", templateCode: "UL_0316", ok: true };
    },
  });
  const s = await runJobAlertLoop(deps);
  assert.equal(sentTo.length, 5);
  assert.equal(s.remaining, 1);
  assert.match(s.aborted ?? "", /접수 여부 모름이 연달아 3번/);
  assert.deepEqual(ops, ["job-alert-aborted"]);
});

test("확실한 실패(uncertain 아님)는 연달아 나와도 멈추지 않는다", async () => {
  const users = ["u1", "u2", "u3", "u4"];
  const { deps, sentTo } = fakeDeps({
    targets: users.map((u) => target(u)),
    profiles: new Map(users.map((u, i) => [u, { name: u, phone: `0101111000${i}` }])),
    sendResult: () => ({ channel: "aligo_alimtalk", templateCode: "UL_0316", ok: false, error: "템플릿 불일치" }),
  });
  const s = await runJobAlertLoop(deps);
  assert.equal(sentTo.length, 4);
  assert.equal(s.failed, 4);
  assert.equal(s.aborted, undefined);
});

/** 가짜 잠금 표: kst_date 한 줄. 동시 실행 흉내를 위해 줄을 직접 바꿀 수 있다. */
function fakeLockStore(initial?: { startedAt: string; runId: string }, opts: { missing?: boolean; insertError?: string } = {}) {
  let row: { startedAt: string; runId: string } | null = initial ?? null;
  const calls: string[] = [];
  const store: JobAlertLockStore = {
    insert: async (_d, runId, startedAtIso) => {
      calls.push("insert");
      if (opts.missing) return { error: { code: "PGRST205", message: "Could not find the table" } };
      if (opts.insertError) return { error: { code: "XX000", message: opts.insertError } };
      if (row) return { error: { code: "23505", message: "duplicate key" } };
      row = { startedAt: startedAtIso, runId };
      return { error: null };
    },
    read: async () => {
      calls.push("read");
      return { startedAt: row?.startedAt ?? null, error: null };
    },
    takeOver: async (_d, runId, startedAtIso, staleBeforeIso) => {
      calls.push("takeOver");
      if (row && row.startedAt < staleBeforeIso) {
        row = { startedAt: startedAtIso, runId };
        return { updated: 1, error: null };
      }
      return { updated: 0, error: null };
    },
    release: async (_d, runId) => {
      calls.push("release");
      if (row?.runId === runId) row = null;
      return { error: null };
    },
  };
  return { store, calls, get row() { return row; } };
}

const NOW = Date.parse("2026-12-09T01:00:00Z");

test("실행 잠금: 처음이면 잡는다", async () => {
  const f = fakeLockStore();
  assert.deepEqual(await acquireJobAlertRunLock(f.store, { kstDate: TODAY, runId: "a", now: NOW }), { status: "acquired" });
  assert.equal(f.row?.runId, "a");
});

test("실행 잠금: 10분 안에 시작한 다른 실행이 있으면 건너뛴다(busy)", async () => {
  const startedAt = new Date(NOW - 60_000).toISOString();
  const f = fakeLockStore({ startedAt, runId: "other" });
  assert.deepEqual(await acquireJobAlertRunLock(f.store, { kstDate: TODAY, runId: "b", now: NOW }), { status: "busy", startedAt });
  assert.equal(f.row?.runId, "other");
});

test("실행 잠금: 10분 넘은 잠금(죽은 실행)은 가져오고, 동시에 가져오려 하면 한쪽만 이긴다", async () => {
  const f = fakeLockStore({ startedAt: new Date(NOW - JOB_ALERT_LOCK_STALE_MS - 1000).toISOString(), runId: "dead" });
  const [x, y] = await Promise.all([
    acquireJobAlertRunLock(f.store, { kstDate: TODAY, runId: "x", now: NOW }),
    acquireJobAlertRunLock(f.store, { kstDate: TODAY, runId: "y", now: NOW }),
  ]);
  const statuses = [x.status, y.status].sort();
  assert.deepEqual(statuses, ["acquired", "busy"]);
  assert.ok(f.row?.runId === "x" || f.row?.runId === "y");
});

test("실행 잠금: 앞 실행이 그 사이 잠금을 풀었으면 한 번 더 넣어 잡는다", async () => {
  const f = fakeLockStore({ startedAt: new Date(NOW - 1000).toISOString(), runId: "other" });
  const realTake = f.store.takeOver;
  f.store.takeOver = async (...args) => {
    const r = await realTake(...args);
    await f.store.release(TODAY, "other"); // takeOver 와 read 사이에 앞 실행이 끝남
    return r;
  };
  assert.deepEqual(await acquireJobAlertRunLock(f.store, { kstDate: TODAY, runId: "c", now: NOW }), { status: "acquired" });
  assert.equal(f.row?.runId, "c");
});

test("실행 잠금: 표가 없으면(마이그레이션 전) no_table — 잠금 없이 진행, 다른 오류는 던진다", async () => {
  assert.deepEqual(await acquireJobAlertRunLock(fakeLockStore(undefined, { missing: true }).store, { kstDate: TODAY, runId: "a", now: NOW }), {
    status: "no_table",
  });
  assert.equal(isMissingTableError({ code: "42P01" }), true);
  assert.equal(isMissingTableError({ code: "23505" }), false);
  await assert.rejects(
    acquireJobAlertRunLock(fakeLockStore(undefined, { insertError: "db down" }).store, { kstDate: TODAY, runId: "a", now: NOW }),
    /db down/,
  );
});

test("회원이 차단한 사장님의 공고는 고르지 않는다(다른 회원에게는 그대로)", async () => {
  const { deps, rows } = fakeDeps({
    targets: [target("u1"), target("u2")],
    profiles: new Map([
      ["u1", { name: "가", phone: "01011112222" }],
      ["u2", { name: "나", phone: "01033334444" }],
    ]),
    jobsFor: async () => [job("j1", { employer_business_id: "biz-1" }), job("j2")],
    blockedBusinessesByUser: new Map([["u1", new Set(["biz-1"])]]),
  });
  await runJobAlertLoop(deps);
  const sent = [...rows.values()].filter((r) => r.status === "sent").map((r) => `${r.user_id}:${r.job_id}`);
  assert.deepEqual(sent, ["u1:j2", "u2:j1"]);
});
