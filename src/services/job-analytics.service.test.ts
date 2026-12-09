import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAssessmentToJobMatchRate } from "./job-analytics.service";

const result = (userId: string, code: string, completedAt = "2026-12-01T00:00:00Z") => ({
  userId,
  completedAt,
  recommendations: [{ jobCategoryCode: code }] as never,
});
const interest = (userId: string, occupationId: string, interestScore: number, source = "JOB_BEHAVIOR") => ({
  userId,
  occupationId,
  interestScore,
  source,
});

test("직업검사 TOP1 과 실제 관심 TOP1 이 같은 회원 비율(최신 결과 · 행동 관심만)", () => {
  const r = computeAssessmentToJobMatchRate(
    [result("u1", "A", "2026-11-01T00:00:00Z"), result("u1", "B", "2026-12-01T00:00:00Z"), result("u2", "C"), result("u3", "D")],
    [interest("u1", "B", 5), interest("u1", "A", 3), interest("u2", "X", 9), interest("u2", "C", 1), interest("u3", "D", 9, "MANUAL")],
    new Set(),
  );
  // u1: 최신 B = 행동 TOP B → 일치 · u2: C ≠ X · u3: 행동 관심 없음(MANUAL 은 안 셈) → 분모에서 빠짐
  assert.deepEqual(r, { matched: 1, total: 2 });
});

test("직원 · 테스트 계정은 조회 수 카드와 같이 분자 · 분모에서 뺀다", () => {
  const r = computeAssessmentToJobMatchRate(
    [result("u1", "A"), result("staff", "A")],
    [interest("u1", "A", 1), interest("staff", "A", 1)],
    new Set(["staff"]),
  );
  assert.deepEqual(r, { matched: 1, total: 1 });
});
