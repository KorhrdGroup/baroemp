import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSalesPriority, type SalesAction, type SalesPriorityInput } from "./sales-priority";

const base = (over: Partial<SalesPriorityInput> = {}): SalesPriorityInput => ({
  occupationName: "사회복지사",
  missingQualifications: ["사회복지사 2급"],
  actions: new Set<SalesAction>(),
  ...over,
});

test("지원금 진단 없이도 직업진단 교육 의향 '높음' + 자격 없음이면 1순위", () => {
  const r = computeSalesPriority(base({ trainingIntent: "high" }));
  assert.equal(r.priority, 1);
  assert.match(r.salesAngle ?? "", /사회복지사 2급 취득/);
  assert.ok(r.reasons.includes("교육 의향 높음(직업진단)"));
});

test("예전 규칙 유지: 지원금 진단 훈련의향 4점 + 자격 없음이면 1순위, 국취Ⅰ 후보면 교육비 멘트 덧붙임", () => {
  const r = computeSalesPriority(base({ supportTrainingWillingness: 4, insurance: "no", incomeBand: "low" }));
  assert.equal(r.priority, 1);
  assert.match(r.salesAngle ?? "", /국취Ⅰ/);
});

test("교육 의향 답이 없어도 자격 없음 + 상담 신청 또는 행동 2가지면 1순위", () => {
  assert.equal(computeSalesPriority(base({ actions: new Set<SalesAction>(["consult"]) })).priority, 1);
  assert.equal(computeSalesPriority(base({ actions: new Set<SalesAction>(["bookmark", "apply"]) })).priority, 1);
});

test("짧은 교육 가능 + 자격 없음: 행동 없으면 2순위, 행동 1가지면 1순위", () => {
  assert.equal(computeSalesPriority(base({ trainingIntent: "short" })).priority, 2);
  assert.equal(computeSalesPriority(base({ trainingIntent: "short", actions: new Set<SalesAction>(["content_view"]) })).priority, 1);
});

test("교육 의향 '없음'이라고 직접 답하면 행동이 많아도 1순위로 올리지 않는다", () => {
  const r = computeSalesPriority(base({ trainingIntent: "none", actions: new Set<SalesAction>(["bookmark", "apply", "consult"]) }));
  assert.equal(r.priority, 2);
  assert.equal(r.salesAngle, "상담 신청 내용 확인부터");
});

test("직업진단 결과가 없으면 자격 스토리는 없고, 국취Ⅰ 후보 · 행동으로만 2순위", () => {
  const noOcc = { occupationName: undefined, missingQualifications: [] };
  assert.equal(computeSalesPriority(base({ ...noOcc })).priority, 3);
  assert.equal(computeSalesPriority(base({ ...noOcc, insurance: "no", incomeBand: "low" })).priority, 2);
  assert.equal(computeSalesPriority(base({ ...noOcc, actions: new Set<SalesAction>(["bookmark"]) })).priority, 3);
  assert.equal(computeSalesPriority(base({ ...noOcc, actions: new Set<SalesAction>(["bookmark", "content_view"]) })).priority, 2);
});

test("직업진단 답과 지원금 진단 답이 다르면 높은 쪽을 쓴다", () => {
  const r = computeSalesPriority(base({ trainingIntent: "short", supportTrainingWillingness: 5 }));
  assert.equal(r.priority, 1);
  assert.ok(r.reasons.includes("교육 의향 높음(지원금 진단)"));
});

test("직업진단에서 '교육 없이 바로'를 직접 고르면 지원금 진단 훈련의향보다 그 답을 따른다(공고만 연결과 같은 기준)", () => {
  const r = computeSalesPriority(base({ trainingIntent: "none", supportTrainingWillingness: 5 }));
  assert.equal(r.priority, 3);
  assert.ok(r.reasons.includes("교육 의향 없음(직업진단)"));
  const kua = computeSalesPriority(base({ trainingIntent: "none", supportTrainingWillingness: 5, insurance: "no", incomeBand: "low" }));
  assert.equal(kua.priority, 2);
  assert.ok(!kua.salesAngle?.includes("내일배움카드"));
});
