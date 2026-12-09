import { test } from "node:test";
import assert from "node:assert/strict";
import { SUPPORT_CATEGORY_LABELS, type MatchResult, type SupportCategory } from "@/types";
import { chunkIds, groupSupportMatches, topSupportMatches } from "./support-result";

const match = (targetId: string, score: number, grade?: MatchResult["grade"]): MatchResult => ({
  id: `m-${targetId}`,
  sourceType: "user",
  sourceId: "u1",
  targetType: "support_program",
  targetId,
  score,
  grade,
  reasons: [],
  computedAt: "2026-12-09T00:00:00Z",
});
const program = (id: string, category: SupportCategory, audience?: "personal" | "business" | "both") => ({ id, category, audience });

test("결과 묶기: 못 찾은 제도 · 사업주 전용은 빼고, 등급 없으면 확인 필요, 총수는 매칭 수 그대로", () => {
  const r = groupSupportMatches(
    [match("a", 90, "HIGH"), match("gone", 80, "HIGH"), match("biz", 99, "HIGH"), match("b", 50), match("both", 40, "MEDIUM")],
    [program("a", "employment"), program("biz", "employment", "business"), program("b", "training"), program("both", "training", "both")],
  );
  assert.deepEqual(r.gradeCounts, { HIGH: 1, MEDIUM: 1, CHECK_REQUIRED: 1, LOW: 0 });
  assert.equal(r.totalCount, 5);
  assert.deepEqual(
    r.categories.map((c) => [c.category, c.items.map((i) => i.program.id)]),
    [
      ["training", ["b", "both"]],
      ["employment", ["a"]],
    ],
  );
});

test("결과 묶기: 묶음 안은 점수 높은 차례(같으면 매칭 차례), 묶음은 많은 차례(같으면 먼저 나온 분야)", () => {
  const r = groupSupportMatches(
    [match("e1", 10), match("t1", 30), match("e2", 70), match("t2", 30), match("l1", 99)],
    [program("e1", "employment"), program("e2", "employment"), program("t1", "training"), program("t2", "training"), program("l1", "living")],
  );
  assert.deepEqual(
    r.categories.map((c) => [c.category, c.items.map((i) => i.program.id)]),
    [
      ["employment", ["e2", "e1"]],
      ["training", ["t1", "t2"]],
      ["living", ["l1"]],
    ],
  );
  assert.equal(r.categories[0].label, SUPPORT_CATEGORY_LABELS.employment);
});

test("노출 기록: 묶음 차례대로 위 8장, 등급 없으면 확인 필요", () => {
  const ids = Array.from({ length: 10 }, (_, k) => `p${k}`);
  const r = groupSupportMatches(
    ids.map((id, k) => match(id, 100 - k, k === 0 ? undefined : "MEDIUM")),
    ids.map((id) => program(id, "employment")),
  );
  const top = topSupportMatches(r.categories);
  assert.equal(top.length, 8);
  assert.deepEqual(top[0], { supportProgramId: "p0", matchScore: 100, eligibilityGrade: "CHECK_REQUIRED" });
  assert.equal(top[7].supportProgramId, "p7");
});

test("번호 묶음: 겹침 없이 크기대로", () => {
  assert.deepEqual(chunkIds(["a", "b", "a", "c", "d", "e"], 2), [["a", "b"], ["c", "d"], ["e"]]);
  assert.deepEqual(chunkIds([], 150), []);
});

/*
  웹 결과(getSupportResultView: 제도 전부 select("*"))와 앱 결과(getAppSupportResultGroups: 매칭된 제도만 · 카드 열만)가
  같은 매칭에 같은 등급 수 · 총수 · 묶음 · 차례를 내는지 목업 저장소로 나란히 돌린다. 운영 DB 에는 닿지 않는다(목업 모드를 강제).
*/
test("웹 결과와 같다: 같은 진단 · 같은 매칭이면 등급 수 · 총수 · 묶음 · 차례 · 노출 기록이 같다", async () => {
  process.env.DATA_SOURCE_MODE = "mock";
  // 서버 전용 표시(server-only)는 시험에서 빈 모듈로
  require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;
  const { isMockMode } = await import("@/lib/data/mode");
  assert.equal(isMockMode(), true, "목업 모드에서만 돌린다");
  const repos = await import("@/lib/repositories");
  const { getSupportResultView } = await import("@/services/support-search.service");
  const { getAppSupportResultGroups } = await import("@/services/app-support.service");

  const programs = repos.getSupportProgramRepository();
  const base = { organization: "시험 기관", status: "published" as const, isActive: true, careerRelevanceScore: 80 };
  const biz = await programs.create({ ...base, title: "사업주 전용", category: "employment", audience: "business" });
  const off = await programs.create({ ...base, title: "끝난 제도", category: "employment", isActive: false });
  const low = await programs.create({ ...base, title: "관련도 낮음", category: "living", careerRelevanceScore: 1 });

  const sessions = repos.getSupportAssessmentSessionRepository();
  const session = await sessions.create({ userId: "support-result-test-user", answers: {} });
  await sessions.update(session.id, { status: "completed", completedAt: new Date().toISOString() });

  const matches = repos.getMatchResultRepository();
  const rows: [string, number, MatchResult["grade"]][] = [
    ["support-001", 90, "HIGH"],
    ["support-002", 70, "MEDIUM"],
    ["support-004", 60, undefined],
    ["support-005", 60, "CHECK_REQUIRED"],
    ["support-006", 60, "MEDIUM"],
    ["support-003", 40, "LOW"],
    [biz.id, 95, "HIGH"],
    [off.id, 99, "HIGH"],
    [low.id, 88, "HIGH"],
    ["no-such-program", 50, "HIGH"],
  ];
  for (const [targetId, score, grade] of rows) {
    await matches.create({
      sourceType: "user",
      sourceId: "support-result-test-user",
      userId: "support-result-test-user",
      targetType: "support_program",
      targetId,
      score,
      grade,
      reasons: [],
    });
  }

  const web = await getSupportResultView(session.id);
  assert.ok(web);
  const app = await getAppSupportResultGroups(session);

  const shape = (categories: { category: string; label: string; items: { program: { id: string }; matchResult: MatchResult }[] }[]) =>
    categories.map((c) => ({
      category: c.category,
      label: c.label,
      items: c.items.map((i) => [i.program.id, i.matchResult.score, i.matchResult.grade]),
    }));
  assert.deepEqual(app.gradeCounts, web.gradeCounts);
  assert.equal(app.totalCount, web.totalCount);
  assert.deepEqual(shape(app.categories), shape(web.categories));
  assert.ok(app.categories.length >= 2 && app.categories.some((c) => c.items.length >= 2), "묶음 · 차례를 견줄 만큼 결과가 있다");
  // 웹 결과 화면의 노출 기록(SupportMatchViewTracker 에 넘기는 위 8장)과도 같다
  const webTracked = web.categories
    .flatMap((c) => c.items)
    .slice(0, 8)
    .map(({ program, matchResult }) => ({
      supportProgramId: program.id,
      matchScore: matchResult.score,
      eligibilityGrade: String(matchResult.grade ?? "CHECK_REQUIRED"),
    }));
  assert.deepEqual(topSupportMatches(app.categories), webTracked);
  // 뺄 것은 빠졌다(사업주 전용 · 끝난 제도 · 관련도 낮음 · 없는 제도)
  const shown = app.categories.flatMap((c) => c.items.map((i) => i.program.id));
  for (const id of [biz.id, off.id, low.id, "no-such-program"]) assert.equal(shown.includes(id), false);
  assert.equal(app.totalCount, rows.length);
});
