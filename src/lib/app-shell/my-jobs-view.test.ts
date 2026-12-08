import { test } from "node:test";
import assert from "node:assert/strict";
import { daysLeftUntil, directStatusLabel, distinctInOrder, listableJob, mergeApplied, parseMyJobsTab } from "./my-jobs-view";

test("탭 값: 모르는 값은 찜 탭", () => {
  assert.equal(parseMyJobsTab("applied"), "applied");
  assert.equal(parseMyJobsTab("viewed"), "viewed");
  assert.equal(parseMyJobsTab(undefined), "saved");
  assert.equal(parseMyJobsTab("toString"), "saved");
});

test("최근 본 공고: 처음 나온 순서로 서로 다른 것만, 번호 없는 기록은 뺀다, 개수 제한", () => {
  assert.deepEqual(distinctInOrder(["a", "b", "a", null, "c", undefined, "b"], 10), ["a", "b", "c"]);
  assert.deepEqual(distinctInOrder(["a", "b", "c", "d"], 2), ["a", "b"]);
  assert.deepEqual(distinctInOrder([], 5), []);
});

test("지원한 공고 합치기: 공고마다 한 줄, 취소한 직접 지원은 직접 지원이 아님, 새것부터", () => {
  const list = mergeApplied(
    [
      { jobId: "a", status: "interview", createdAt: "2026-12-01T00:00:00Z" },
      { jobId: "b", status: "applied", createdAt: "2026-12-03T00:00:00Z" },
      { jobId: "c", status: "applied", createdAt: "2026-12-02T00:00:00Z" },
    ],
    [
      // 직접 지원은 job_applications 에도 남는다 → 한 줄, 직접 지원 상태가 붙는다
      { jobId: "b", status: "viewed", createdAt: "2026-12-03T00:00:01Z" },
      // 취소한 직접 지원: 표시한 지원(c)만 남는다
      { jobId: "c", status: "cancelled", createdAt: "2026-12-02T00:00:00Z" },
      // 직접 지원에만 있는 것도 넣는다
      { jobId: "d", status: "submitted", createdAt: "2026-12-04T00:00:00Z" },
      // 취소한 직접 지원만 있으면 없는 것
      { jobId: "e", status: "cancelled", createdAt: "2026-12-05T00:00:00Z" },
    ],
  );
  assert.deepEqual(
    list.map((x) => [x.jobId, x.stage, x.direct]),
    [
      ["d", null, "submitted"],
      ["b", "applied", "viewed"],
      ["c", "applied", null],
      ["a", "interview", null],
    ],
  );
  // 두 기록이 있으면 먼저 남은 때가 지원한 때
  assert.equal(list.find((x) => x.jobId === "b")?.at, "2026-12-03T00:00:00Z");
  assert.equal(mergeApplied([], []).length, 0);
});

test("목록 · 수 기준: 지워진 공고는 빼고, 숨긴 공고는 지원 탭에만", () => {
  assert.equal(listableJob("saved", null), false);
  assert.equal(listableJob("applied", undefined), false);
  assert.equal(listableJob("saved", { hidden: true }), false);
  assert.equal(listableJob("viewed", { hidden: true }), false);
  assert.equal(listableJob("applied", { hidden: true }), true);
  assert.equal(listableJob("saved", { hidden: false }), true);
});

test("직접 지원 상태 말 · 마감까지 남은 날", () => {
  assert.equal(directStatusLabel("viewed"), "사장님이 이력서를 봤어요");
  assert.equal(directStatusLabel("weird"), "");
  assert.equal(directStatusLabel("constructor"), "");
  const now = Date.parse("2026-12-08T00:00:00Z");
  assert.equal(daysLeftUntil(null, now), null);
  assert.equal(daysLeftUntil("2026-12-10T00:00:00Z", now), 2);
  assert.equal(daysLeftUntil("2026-12-07T00:00:00Z", now), -1);
});
