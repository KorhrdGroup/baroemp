import { test } from "node:test";
import assert from "node:assert/strict";
import { DEACTIVATE_CAPPED_NOTE, DEACTIVATE_DONE_NOTE } from "@/lib/sync/sync-failure";
import { COMPLETE_RUN_FILTER, evaluateSyncSource, worstSyncLevel, type SyncRunLite, type SyncSourceRaw } from "./data-sync-health.service";

const NOW = Date.parse("2026-12-09T03:00:00.000Z");

function run(startedAt: string, status: string, extra: Partial<SyncRunLite> = {}): SyncRunLite {
  return { startedAt, completedAt: startedAt, status, deactivatedCount: 0, errorMessage: null, ...extra };
}

function job(partial: Partial<SyncSourceRaw>): SyncSourceRaw {
  return { source: "work24", kind: "job", lastRun: null, lastOk: null, lastComplete: null, lastFailed: null, ...partial };
}

test("공고: 끝까지 마친 동기화가 2일 안이면 정상", () => {
  const complete = run("2026-12-08T18:00:00.000Z", "success", { deactivatedCount: 3000 });
  const h = evaluateSyncSource(job({ lastRun: complete, lastOk: complete, lastComplete: complete }), NOW);
  assert.equal(h.level, "ok");
  assert.equal(h.label, "고용24 공고");
  assert.equal(h.failureLabel, null);
});

test("공고: 청크는 매일 성공해도 끝까지 못 갔으면(12월 첫 주 상황) 빨강 + 이유", () => {
  const h = evaluateSyncSource(
    job({
      lastRun: run("2026-12-08T18:03:29.000Z", "failed", { errorMessage: "fetch failed" }),
      lastOk: run("2026-12-08T18:02:00.000Z", "success"),
      lastComplete: run("2026-08-27T02:59:37.000Z", "success", { deactivatedCount: 60 }),
      lastFailed: run("2026-12-08T18:03:29.000Z", "failed", { errorMessage: "fetch failed" }),
    }),
    NOW,
  );
  assert.equal(h.level, "stale");
  assert.match(h.note, /104일째 갱신 안 됨/);
  assert.match(h.note, /중간까지만/);
  assert.equal(h.failureLabel, "외부 API 연결 실패");
  assert.equal(h.failureDetail, "fetch failed");
  assert.equal(h.lastOkAt, "2026-12-08T18:02:00.000Z");
});

test("공고: 기준 안인데 그 뒤 실패가 있으면 주의(노랑)", () => {
  const complete = run("2026-12-07T18:00:00.000Z", "success", { deactivatedCount: 10 });
  const failed = run("2026-12-08T18:00:00.000Z", "failed", {
    errorMessage: "[JobRepository.deactivateStale] Supabase 작업 실패: canceling statement due to statement timeout | 57014",
  });
  const h = evaluateSyncSource(job({ lastRun: failed, lastOk: complete, lastComplete: complete, lastFailed: failed }), NOW);
  assert.equal(h.level, "warn");
  assert.equal(h.failureLabel, "DB 시간 초과");
});

test("이미 회복한 옛 실패는 이유를 띄우지 않는다", () => {
  const complete = run("2026-12-08T18:00:00.000Z", "success", { deactivatedCount: 10 });
  const oldFail = run("2026-12-05T18:00:00.000Z", "failed", { errorMessage: "fetch failed" });
  const h = evaluateSyncSource(job({ lastRun: complete, lastOk: complete, lastComplete: complete, lastFailed: oldFail }), NOW);
  assert.equal(h.level, "ok");
  assert.equal(h.failureLabel, null);
  assert.equal(h.lastFailedAt, "2026-12-05T18:00:00.000Z");
});

test("끝 기록 없이 30분 넘게 running 이면 주의", () => {
  const complete = run("2026-12-08T18:00:00.000Z", "success", { deactivatedCount: 10 });
  const stuck = { ...run("2026-12-09T01:00:00.000Z", "running"), completedAt: null };
  const h = evaluateSyncSource(job({ lastRun: stuck, lastOk: complete, lastComplete: complete }), NOW);
  assert.equal(h.level, "warn");
  assert.match(h.note, /멈춰/);
});

test("공고: 기록이 하나도 없으면 빨강", () => {
  const h = evaluateSyncSource(job({}), NOW);
  assert.equal(h.level, "stale");
  assert.match(h.note, /기록이 없습니다/);
});

test("지원금: 마지막 성공 기준 14일", () => {
  const base: SyncSourceRaw = {
    source: "public_service",
    kind: "support",
    lastRun: null,
    lastOk: run("2026-08-31T06:10:08.000Z", "success"),
    lastComplete: null,
    lastFailed: null,
  };
  const stale = evaluateSyncSource(base, NOW);
  assert.equal(stale.level, "stale");
  assert.equal(stale.staleDays, 14);
  assert.equal(stale.lastGoodAt, "2026-08-31T06:10:08.000Z");
  assert.equal(stale.label, "지원금(정부24)");

  const fresh = evaluateSyncSource({ ...base, lastOk: run("2026-11-30T00:00:00.000Z", "success") }, NOW);
  assert.equal(fresh.level, "ok");
});

test("주의(노랑)일 때는 문구에 '정상'을 쓰지 않고 이유를 적는다", () => {
  const complete = run("2026-12-07T18:00:00.000Z", "success", { deactivatedCount: 10 });
  const failed = run("2026-12-08T18:00:00.000Z", "failed", { errorMessage: "fetch failed" });
  const h = evaluateSyncSource(job({ lastRun: failed, lastOk: complete, lastComplete: complete, lastFailed: failed }), NOW);
  assert.equal(h.level, "warn");
  assert.doesNotMatch(h.note, /정상/);
  assert.match(h.note, /실패한 실행/);

  const ok = evaluateSyncSource(job({ lastRun: complete, lastOk: complete, lastComplete: complete }), NOW);
  assert.equal(ok.note, "정상");
});

test("공고: 끝까지 갔지만 끄기가 시간 상한에서 멈췄으면 주의(노랑) + 이유", () => {
  const capped = run("2026-12-08T18:00:00.000Z", "success", { deactivatedCount: 50_000, errorMessage: DEACTIVATE_CAPPED_NOTE });
  const h = evaluateSyncSource(job({ lastRun: capped, lastOk: capped, lastComplete: capped }), NOW);
  assert.equal(h.level, "warn");
  assert.match(h.note, /시간 상한에서 멈췄습니다/);
  assert.doesNotMatch(h.note, /정상/);
  assert.equal(h.failureLabel, null);
  assert.equal(h.lastGoodAt, "2026-12-08T18:00:00.000Z");
});

test("사회복지시설: 끈 건수 0이어도 '끄기 완료' 표시가 있는 성공이면 정상(빨강 아님)", () => {
  // lastComplete 는 조회에서 "끈 건수 > 0 또는 끄기 표시"로 고른다 — 표시만 있는 0건 실행이 잡혀 온 경우
  const done = run("2026-12-08T19:30:00.000Z", "success", { deactivatedCount: 0, errorMessage: DEACTIVATE_DONE_NOTE });
  const h = evaluateSyncSource(job({ source: "ssis_welfare", lastRun: done, lastOk: done, lastComplete: done }), NOW);
  assert.equal(h.level, "ok");
  assert.equal(h.note, "정상");
});

test("가장 나쁜 상태 — 카드 테두리는 stale 일 때만 빨강", () => {
  assert.equal(worstSyncLevel([]), "ok");
  assert.equal(worstSyncLevel(["ok", "warn", "ok"]), "warn");
  assert.equal(worstSyncLevel(["warn", "stale", "ok"]), "stale");
});

test("끝까지 마친 실행 조회 조건: 끈 건수 > 0 또는 '끄기' 표시(공백 없는 like 패턴)", () => {
  assert.equal(COMPLETE_RUN_FILTER, "deactivated_count.gt.0,error_message.like.끄기*");
  assert.doesNotMatch(COMPLETE_RUN_FILTER, /\s/);
  for (const note of [DEACTIVATE_DONE_NOTE, DEACTIVATE_CAPPED_NOTE]) assert.ok(note.startsWith("끄기"));
});
