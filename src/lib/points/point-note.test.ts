import { test } from "node:test";
import assert from "node:assert/strict";
import { mergePointNotes, parsePointNotes, serializePointNotes, unseenPointNotes } from "./point-note";

test("쪽지를 쓰고 다시 읽는다(인코딩된 채 · 풀린 채 모두)", () => {
  const raw = serializePointNotes([{ amount: 3000, label: "희망 조건 입력" }]);
  assert.deepEqual(parsePointNotes(raw), [{ amount: 3000, label: "희망 조건 입력" }]);
  assert.deepEqual(parsePointNotes(encodeURIComponent(raw)), [{ amount: 3000, label: "희망 조건 입력" }]);
});

test("모양이 틀리거나 금액이 이상한 쪽지는 버린다", () => {
  assert.deepEqual(parsePointNotes("%%%"), []);
  assert.deepEqual(parsePointNotes(encodeURIComponent('{"amount":1}')), []);
  const raw = encodeURIComponent(JSON.stringify([{ amount: -1, label: "a" }, { amount: 1.5, label: "b" }, { amount: 999999, label: "c" }, { amount: 500, label: "ok" }]));
  assert.deepEqual(parsePointNotes(raw), [{ amount: 500, label: "ok" }]);
});

test("여러 건은 합계 하나로 알린다", () => {
  assert.deepEqual(
    mergePointNotes([
      { amount: 10000, label: "가입 축하" },
      { amount: 3000, label: "희망 조건 입력" },
      { amount: 3000, label: "희망 조건 입력" },
    ]),
    { amount: 16000, label: "가입 축하 · 희망 조건 입력" },
  );
  assert.equal(mergePointNotes([]), null);
});

test("이미 알린 쪽지는 다시 알리지 않는다", () => {
  const raw = serializePointNotes([
    { id: "a1", amount: 3000, label: "희망 조건 입력" },
    { id: "b2", amount: 5000, label: "이력서 등록" },
  ]);
  assert.deepEqual(unseenPointNotes(parsePointNotes(raw), new Set(["a1"])), [{ id: "b2", amount: 5000, label: "이력서 등록" }]);
});
