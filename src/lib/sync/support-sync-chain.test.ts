import { test } from "node:test";
import assert from "node:assert/strict";
import { readCarry, saveErrorReason, staleBlockReason, staleCutoff, writeCarry } from "./support-sync-chain";

const carry = { runId: "a1b2c3d4-0000-4000-8000-000000000000", staleBefore: "2026-12-17T02:00:00.000Z", fetched: 3000, added: 5, updated: 2995, errors: 0, total: 10858 };

test("이어 달리기 값은 주소에 실었다가 그대로 읽는다", () => {
  const q = new URLSearchParams();
  writeCarry(q, 31, carry);
  assert.deepEqual(readCarry(new URLSearchParams(q.toString())), { startPage: 31, carry });
  assert.deepEqual(readCarry(new URLSearchParams()), { startPage: 1, carry: null });
});

test("망가진 값이면 달리지 않는다", () => {
  const bad = (k: string, v: string) => {
    const q = new URLSearchParams();
    writeCarry(q, 31, carry);
    q.set(k, v);
    return readCarry(q);
  };
  for (const [k, v] of [["startPage", "301"], ["startPage", "1"], ["startPage", "x"], ["runId", "1"], ["staleBefore", "어제"], ["acc", "1.2.3.4"], ["acc", "1.2.3.-4.5"], ["acc", "...."], ["acc", ""]]) assert.equal(bad(k, v), null, `${k}=${v}`);
});

test("목록이 덜 오거나 내릴 것이 너무 많으면 내리지 않는다", () => {
  const ok = { fresh: 10858, total: 10858, stale: 252 };
  assert.equal(staleBlockReason(ok), null);
  assert.equal(staleBlockReason({ ...ok, fresh: 10840 }), null);
  assert.match(staleBlockReason({ ...ok, fresh: 10650 })!, /다 받지 못함/);
  assert.match(staleBlockReason({ ...ok, fresh: 9900, stale: 958 })!, /다 받지 못함/);
  assert.match(staleBlockReason({ ...ok, fresh: 6000, total: 6000, stale: 4963 })!, /너무 많음/);
});

test("저장이 무더기로 실패하면 성공으로 남기지 않는다", () => {
  assert.equal(saveErrorReason(0), null);
  assert.equal(saveErrorReason(30), null);
  assert.equal(saveErrorReason(31), "저장 실패: 31건");
});

test("연달아 안 보였을 때만 내리도록 여드레를 더 기다린다", () => {
  assert.equal(staleCutoff("2026-12-22T17:00:00.000Z"), "2026-12-14T17:00:00.000Z");
});
