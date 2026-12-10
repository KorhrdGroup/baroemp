import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlockedJob, withoutBlockedBusinesses } from "./blocked";

const jobs = [
  { id: "a" }, // 수집 공고(사업자 없음)
  { id: "b", employerBusinessId: "biz-1" },
  { id: "c", employerBusinessId: "biz-2" },
  { id: "d", employerBusinessId: null },
];

test("차단한 사업자의 공고만 뺀다(수집 공고 · 다른 사업자는 그대로)", () => {
  assert.deepEqual(
    withoutBlockedBusinesses(jobs, new Set(["biz-1"])).map((j) => j.id),
    ["a", "c", "d"],
  );
});

test("차단이 없으면 같은 배열 그대로", () => {
  assert.equal(withoutBlockedBusinesses(jobs, new Set()), jobs);
});

test("isBlockedJob", () => {
  assert.equal(isBlockedJob({ employerBusinessId: "biz-2" }, new Set(["biz-2"])), true);
  assert.equal(isBlockedJob({ employerBusinessId: "biz-2" }, new Set(["biz-1"])), false);
  assert.equal(isBlockedJob({}, new Set(["biz-1"])), false);
});
