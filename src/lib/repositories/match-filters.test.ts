import { test } from "node:test";
import assert from "node:assert/strict";

/*
  목업 저장소로만 돈다(운영 DB 에 닿지 않게 목업 모드를 강제).
  회원 상세가 쓰는 두 조회: 한 회원의 리드(findAll({ userId })) · 맞는 지원금 후보(findMatchCandidates).
*/
process.env.DATA_SOURCE_MODE = "mock";

test("리드: userId 로 그 회원 것만", async () => {
  const { getLeadRepository } = await import("@/lib/repositories");
  const repo = getLeadRepository();
  const created = await repo.create({ userId: "lead-filter-test-user", name: "시험" });
  const mine = await repo.findAll({ userId: "lead-filter-test-user" });
  assert.deepEqual(
    mine.map((l) => l.id),
    [created.id],
  );
  assert.deepEqual(await repo.findAll({ userId: "nobody" }), []);
});

test("지원금 후보: 열려 있고 점수를 줄 수 있는 것만", async () => {
  const { isMockMode } = await import("@/lib/data/mode");
  assert.equal(isMockMode(), true, "목업 모드에서만 돌린다");
  const { getSupportProgramRepository } = await import("@/lib/repositories");
  const repo = getSupportProgramRepository();
  const base = { organization: "시험 기관", status: "published" as const, isActive: true, careerRelevanceScore: 50 };
  const ok = await repo.create({ ...base, title: "후보-맞음", targetAgeGroups: ["30s"], regionScope: "seoul" });
  const ended = await repo.create({
    ...base,
    title: "후보-마감",
    targetAgeGroups: ["30s"],
    applicationEndAt: "2000-01-01T00:00:00.000Z",
  });
  const otherRegion = await repo.create({ ...base, title: "후보-부산", targetAgeGroups: ["30s"], regionScope: "busan" });
  const noOverlap = await repo.create({ ...base, title: "후보-안겹침", targetAgeGroups: ["60s"] });
  const biz = await repo.create({ ...base, title: "후보-기업", targetAgeGroups: ["30s"], audience: "business" });
  const irrelevant = await repo.create({ ...base, title: "후보-관련도낮음", targetAgeGroups: ["30s"], careerRelevanceScore: 0 });

  const ids = new Set((await repo.findMatchCandidates({ ageGroup: "30s", region: "seoul" })).map((p) => p.id));
  assert.equal(ids.has(ok.id), true);
  for (const p of [ended, otherRegion, noOverlap, biz, irrelevant]) assert.equal(ids.has(p.id), false, p.title);
  assert.deepEqual(await repo.findMatchCandidates({}), [], "겹칠 조건이 없으면 후보 없음");
});
