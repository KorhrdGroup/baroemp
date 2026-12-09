import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeCompletedSupportSessions } from "./support-analytics.service";

test("완료 진단 요약: 직원 · 테스트 계정 진단 · 리드는 빼고, 비회원 진단은 센다", () => {
  const sessions = [
    { userId: "u1", answers: { ageGroup: "40s", region: "seoul", trainingWillingness: 5 } },
    { userId: "staff", answers: { ageGroup: "40s", region: "seoul", trainingWillingness: 5 } },
    { userId: undefined, answers: { ageGroup: "50s", region: "busan", trainingWillingness: 2 } },
  ] as never[];
  const leads = [
    { userId: "u1", totalScore: 60 },
    { userId: "staff", totalScore: 100 },
    { userId: "nobody", totalScore: 10 },
  ];
  const s = summarizeCompletedSupportSessions(sessions, leads, new Set(["staff"]));
  assert.equal(s.trainingInterestCount, 1);
  assert.equal(s.avgLeadScoreOfCompletedUsers, 60);
  assert.equal(
    s.ageGroupCounts.reduce((n, r) => n + r.count, 0),
    2,
  );
  assert.equal(s.regionCounts.length, 2);
});

test("완료 진단이 없으면 평균 0", () => {
  const s = summarizeCompletedSupportSessions([], [{ userId: "u1", totalScore: 50 }], new Set());
  assert.equal(s.avgLeadScoreOfCompletedUsers, 0);
  assert.deepEqual(s.ageGroupCounts, []);
});
