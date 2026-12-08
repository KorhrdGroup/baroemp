import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyUpsell, upsellSegments, type UpsellRow } from "./classify";
import type { SalesProduct } from "@/lib/products/match";

const base: UpsellRow = {
  id: "x",
  name: "회원",
  created_at: "2026-12-01T00:00:00Z",
  last_active_at: null,
  training_intent: null,
  education_willingness: null,
  desired_start_timing: null,
  assessed_at: "2026-12-01T00:00:00Z",
  top_occupation: null,
  top_score: null,
  required_qualifications: [],
  held_qualifications: [],
  education_score: null,
  consulted: false,
};
const product = (over: Partial<SalesProduct>): SalesProduct => ({
  id: "sw2",
  name: "사회복지사 2급",
  summary: "",
  linkedOccupations: ["사회복지사", "요양원 사회복지사"],
  minEducation: "high_school",
  requiredQualifications: [],
  excludedQualifications: ["사회복지사 2급"],
  requiresExistingStudent: false,
  durationNote: "",
  priceNote: "",
  funding: "unknown",
  fundingNote: "",
  sortOrder: 10,
  active: true,
  ...over,
});
const products = [product({}), product({ id: "prac", name: "사회복지현장실습", requiresExistingStudent: true, sortOrder: 20 })];
const seg = (p: Partial<UpsellRow>) => classifyUpsell({ ...base, ...p }, products);

test("6번: 묶음은 상품마다 '○○ 대상' → 공고만 연결 → 해당 없음 → 분류 전", () => {
  assert.deepEqual(
    upsellSegments(products).map((s) => s.label),
    ["사회복지사 2급 대상", "사회복지현장실습 대상", "공고만 연결", "해당 없음", "분류 전"],
  );
});

test("7번: 교육 의향을 성향 점수로만 추정한 회원은 '분류 전'", () => {
  const high = seg({ education_score: 80, desired_start_timing: "immediately", top_occupation: "사회복지사" });
  assert.equal(high.segment, "unknown");
  assert.equal(high.trainingEstimated, true);
  assert.match(high.reason, /교육 의향 답 없음/);
  const onboarding = seg({ education_willingness: true, desired_start_timing: "within_1_month" });
  assert.equal(onboarding.segment, "unknown");
  assert.match(onboarding.reason, /가입 때 교육 참여/);
  assert.equal(seg({ assessed_at: null }).reason, "직업진단 전");
});

test("8번: 교육 의향 없음은 취업 시기와 상관없이 '공고만 연결'", () => {
  assert.equal(seg({ training_intent: "none", desired_start_timing: "immediately", top_occupation: "사회복지사" }).segment, "job_now");
  assert.equal(seg({ training_intent: "none", desired_start_timing: "undecided" }).segment, "job_now");
});

test("교육 의향이 있고 1순위 직업이 상품과 연결되면 그 상품 묶음, 이유 한 줄과 학력 확인 표시", () => {
  const m = seg({ training_intent: "short", top_occupation: "요양원 사회복지사", top_score: 81, held_qualifications: ["요양보호사"] });
  assert.equal(m.segment, "product:sw2");
  assert.equal(m.productName, "사회복지사 2급");
  assert.equal(m.reason, "요양보호사 보유, 요양원 사회복지사 추천 81점");
  assert.deepEqual(m.cautions, ["학력 확인 필요(고졸 이상)"]);
});

test("맞는 상품이 없거나 이미 자격이 있으면 '해당 없음'", () => {
  assert.equal(seg({ training_intent: "high", top_occupation: "요양보호사" }).segment, "none");
  assert.equal(seg({ training_intent: "high", top_occupation: "사회복지사", held_qualifications: ["사회복지사 2급"] }).segment, "none");
  assert.equal(seg({ training_intent: "high" }).reason, "1순위 추천 직업 없음");
});
