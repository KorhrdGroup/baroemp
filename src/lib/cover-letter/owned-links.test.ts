import { test } from "node:test";
import assert from "node:assert/strict";
import { isOwnResume, keepOwnIds } from "./owned-links";

test("이력서 연결: 본인 것만", () => {
  assert.equal(isOwnResume({ userId: "u1" }, "u1"), true);
  assert.equal(isOwnResume({ userId: "u2" }, "u1"), false);
  assert.equal(isOwnResume(null, "u1"), false);
  assert.equal(isOwnResume(undefined, "u1"), false);
});

test("재료 경험: 본인 경험뱅크에 있는 것만, 차례 유지 · 겹침 제거", () => {
  assert.deepEqual(keepOwnIds(["e2", "x9", "e1", "e2"], ["e1", "e2", "e3"]), ["e2", "e1"]);
  assert.deepEqual(keepOwnIds(["x9"], ["e1"]), []);
  assert.deepEqual(keepOwnIds([], ["e1"]), []);
  assert.equal(keepOwnIds(undefined, ["e1"]), undefined);
});
