import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeJobSearchInput } from "./job-search-tracking";

test("화면이 보내는 값은 그대로 남는다", () => {
  const out = sanitizeJobSearchInput({
    anonymousId: "anon-123",
    keyword: " 요양 ",
    filter: { keyword: "요양", jobCategories: ["550102"], region: "seoul", isBeginnerFriendly: true, salaryAtLeast: 2000000 },
    resultCount: -1,
  });
  assert.equal(out.anonymousId, "anon-123");
  assert.equal(out.keyword, "요양");
  assert.deepEqual(out.filter, { keyword: "요양", jobCategories: ["550102"], region: "seoul", isBeginnerFriendly: true, salaryAtLeast: 2000000 });
  assert.equal(out.resultCount, -1);
  assert.equal(out.jobCategory, undefined);
});

test("직종은 코드 모양일 때만 쓴다", () => {
  assert.equal(sanitizeJobSearchInput({ filter: { jobCategory: "550102" }, resultCount: 0 }).jobCategory, "550102");
  assert.equal(sanitizeJobSearchInput({ filter: { jobCategory: "care_worker" }, resultCount: 0 }).jobCategory, "care_worker");
  assert.equal(sanitizeJobSearchInput({ filter: { jobCategory: "55*,id.gt.0" }, resultCount: 0 }).jobCategory, undefined);
  assert.equal(sanitizeJobSearchInput({ filter: { jobCategory: "x".repeat(41) }, resultCount: 0 }).jobCategory, undefined);
  assert.equal(sanitizeJobSearchInput({ filter: { jobCategory: ["550102"] }, resultCount: 0 }).jobCategory, undefined);
});

test("길이 · 모양이 이상한 값은 자르거나 버린다", () => {
  const out = sanitizeJobSearchInput({
    anonymousId: "a".repeat(101),
    keyword: "k".repeat(500),
    filter: { nested: { a: 1 }, fn: null, big: "x".repeat(500), list: Array.from({ length: 50 }, () => "y"), n: Infinity },
    resultCount: 1.5,
  });
  assert.equal(out.anonymousId, undefined);
  assert.equal(out.keyword?.length, 100);
  assert.deepEqual(Object.keys(out.filter ?? {}), ["big", "list"]);
  assert.equal((out.filter?.big as string).length, 100);
  assert.equal((out.filter?.list as string[]).length, 30);
  assert.equal(out.resultCount, -1);
});

test("객체가 아닌 입력도 죽지 않는다", () => {
  assert.deepEqual(sanitizeJobSearchInput(null), { anonymousId: undefined, keyword: undefined, filter: undefined, resultCount: -1, jobCategory: undefined });
  assert.equal(sanitizeJobSearchInput({ filter: ["a"] }).filter, undefined);
});
