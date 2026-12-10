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
  웹 결과(getSupportResultView)와 앱 결과(getAppSupportResultGroups)가 같은 진단에 같은 등급 수 · 총수 · 묶음 · 차례를 내는지
  목업 저장소로 나란히 돌린다. 운영 DB 에는 닿지 않는다(목업 모드를 강제).
  12-10: 둘 다 저장본(match_results)을 읽지 않고 진단 답으로 지금 다시 계산한다 — 저장본에 옛 등급이 남아 있어도 화면은 새 계산.
*/
test("웹 결과와 같다: 같은 진단이면 등급 수 · 총수 · 묶음 · 차례 · 노출 기록이 같고, 마감 지난 · 사업주 전용 · 끝난 제도는 빠진다", async () => {
  process.env.DATA_SOURCE_MODE = "mock";
  // 서버 전용 표시(server-only)는 시험에서 빈 모듈로
  require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;
  const { isMockMode } = await import("@/lib/data/mode");
  assert.equal(isMockMode(), true, "목업 모드에서만 돌린다");
  const repos = await import("@/lib/repositories");
  const { getSupportResultView, findCurrentSupportMatchResults } = await import("@/services/support-search.service");
  const { getAppSupportResultGroups } = await import("@/services/app-support.service");

  const programs = repos.getSupportProgramRepository();
  const base = {
    organization: "시험 기관",
    status: "published" as const,
    isActive: true,
    careerRelevanceScore: 80,
    regionScope: "national",
    targetAgeGroups: ["50s" as const],
  };
  const biz = await programs.create({ ...base, title: "사업주 전용", category: "employment", audience: "business" });
  const off = await programs.create({ ...base, title: "끝난 제도", category: "employment", isActive: false });
  const low = await programs.create({ ...base, title: "관련도 낮음", category: "living", careerRelevanceScore: 1 });
  const ended = await programs.create({ ...base, title: "마감 지남", category: "employment", applicationEndAt: "2020-01-01T00:00:00.000Z" });
  const open = await programs.create({ ...base, title: "마감 안 지남", category: "employment", applicationEndAt: "2999-12-31T00:00:00.000Z" });
  const noEnd = await programs.create({ ...base, title: "마감일 없음", category: "training" });

  const sessions = repos.getSupportAssessmentSessionRepository();
  const session = await sessions.create({
    userId: "support-result-test-user",
    answers: { ageGroup: "50s", region: "seoul", employmentStatus: "unemployed", trainingWillingness: 4 },
  });
  await sessions.update(session.id, { status: "completed", completedAt: new Date().toISOString() });

  // 저장본에 옛 등급이 남아 있어도(예: 기준을 바꾸기 전 "가능성 높음") 화면은 읽지 않는다
  await repos.getMatchResultRepository().create({
    sourceType: "user",
    sourceId: "support-result-test-user",
    userId: "support-result-test-user",
    targetType: "support_program",
    targetId: ended.id,
    score: 99,
    grade: "HIGH",
    reasons: [],
  });

  const web = await getSupportResultView(session.id);
  assert.ok(web);
  const app = await getAppSupportResultGroups((await sessions.findById(session.id))!);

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

  const shown = app.categories.flatMap((c) => c.items.map((i) => i.program.id));
  // 뺄 것은 빠졌다(사업주 전용 · 끝난 제도 · 관련도 낮음 · 마감 지남 — 저장본에 HIGH 로 남아 있어도)
  for (const id of [biz.id, off.id, low.id, ended.id]) assert.equal(shown.includes(id), false, id);
  // 마감 안 지남 · 마감일 없음은 그대로
  for (const id of [open.id, noEnd.id]) assert.equal(shown.includes(id), true, id);
  // 마이페이지 건수도 같은 계산
  const current = await findCurrentSupportMatchResults({ userId: "support-result-test-user" });
  assert.equal(current.length, web.totalCount);
  assert.equal(current.some((m) => m.targetId === ended.id), false);
});

test("목록 · 상세의 프로필(취업 프로필)에도 최근 지원금 진단의 가구 특성을 넘긴다 — 진단 결과와 같은 대상 점수(12-10)", async () => {
  process.env.DATA_SOURCE_MODE = "mock";
  require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;
  const repos = await import("@/lib/repositories");
  const { resolveSupportMatchProfile } = await import("@/services/support-search.service");
  const userId = "household-traits-test-user";
  await repos.getCareerProfileRepository().create({ userId, ageGroup: "40s", region: "seoul" });
  assert.equal((await resolveSupportMatchProfile(userId))?.householdTraits, undefined, "진단 전에는 모름");

  const sessions = repos.getSupportAssessmentSessionRepository();
  const older = await sessions.create({ userId, answers: { householdTraits: ["disability"] } });
  await sessions.update(older.id, { status: "completed", completedAt: new Date().toISOString() });
  await new Promise((r) => setTimeout(r, 5));
  const newer = await sessions.create({ userId, answers: { householdTraits: ["single_parent"] } });
  await sessions.update(newer.id, { status: "completed", completedAt: new Date().toISOString() });
  assert.deepEqual((await resolveSupportMatchProfile(userId))?.householdTraits, ["single_parent"]);
});
