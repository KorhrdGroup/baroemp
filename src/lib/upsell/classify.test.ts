import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyUpsell, type UpsellRow } from "./classify";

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
const seg = (p: Partial<UpsellRow>) => classifyUpsell({ ...base, ...p });

test("7번: 교육 의향을 성향 점수로만 추정한 회원은 '분류 전'", () => {
  const high = seg({ education_score: 80, desired_start_timing: "immediately" });
  assert.equal(high.segment, "unknown");
  assert.equal(high.trainingEstimated, true);
  assert.match(high.reason, /교육 의향 답 없음/);
  assert.equal(seg({ education_score: 10 }).segment, "unknown");
  const onboarding = seg({ education_willingness: true, desired_start_timing: "within_1_month" });
  assert.equal(onboarding.segment, "unknown");
  assert.match(onboarding.reason, /가입 때 교육 참여/);
});

test("7번: 교육 의향 정보가 아예 없고 취업 시기만 있으면 '분류 전'(공고만 연결 아님)", () => {
  const m = seg({ desired_start_timing: "immediately" });
  assert.equal(m.segment, "unknown");
  assert.equal(m.reason, "교육 의향 답 없음");
  assert.equal(seg({ assessed_at: null, desired_start_timing: "within_3_months" }).segment, "unknown");
});

test("8번: 즉시 취업 + 교육 의향 없음은 '공고만 연결'", () => {
  const m = seg({ training_intent: "none", desired_start_timing: "immediately" });
  assert.equal(m.segment, "job_now");
  assert.equal(m.reason, "교육 없이 바로 취업 희망");
});

test("직접 답한 회원은 그대로 분류", () => {
  assert.equal(seg({ assessed_at: null }).segment, "unknown");
  assert.equal(seg({ assessed_at: null }).reason, "직업진단 전");
  assert.equal(seg({ training_intent: "high", desired_start_timing: "within_3_months" }).segment, "course_now");
  assert.equal(seg({ training_intent: "short", desired_start_timing: "within_6_months" }).segment, "course_short");
  assert.equal(seg({ training_intent: "none", desired_start_timing: "undecided" }).segment, "nurture");
});
