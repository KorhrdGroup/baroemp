import { test } from "node:test";
import assert from "node:assert/strict";

test("Mock 리드 저장소: listScores 는 모든 리드의 회원 · 점수를, 원래 메서드(findAll)도 그대로", async () => {
  process.env.DATA_SOURCE_MODE = "mock";
  const { getLeadRepository } = await import("./lead-repository");
  const { mockLeads } = await import("@/mocks/leads.mock");
  const repo = getLeadRepository();
  const scores = await repo.listScores();
  assert.equal(scores.length, mockLeads.length);
  assert.deepEqual(scores[0], { userId: mockLeads[0].userId, totalScore: mockLeads[0].score.totalScore });
  assert.equal((await repo.findAll()).length, mockLeads.length);
});
