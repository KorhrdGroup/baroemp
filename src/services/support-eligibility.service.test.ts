import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupportProgram } from "@/types";
import { evaluateSupportEligibilitySync, type SupportMatchProfile } from "./support-eligibility.service";

/*
  12-09 가상 회원 점검: 나이 · 지역만 맞으면 "북한이탈주민 교육비" · "자활근로"가 일반 회원 상위(55점 높음)에 올랐다.
  픽스처 제목 · 지원대상은 운영 support_programs 원문.
*/
function program(partial: Partial<SupportProgram>): SupportProgram {
  return {
    id: "p",
    title: "t",
    organization: "o",
    summary: "",
    description: "",
    category: "employment",
    supportType: "other",
    targetAgeGroups: [],
    targetConditions: [],
    tags: [],
    status: "published",
    isActive: true,
    createdAt: "2026-12-09T00:00:00.000Z",
    updatedAt: "2026-12-09T00:00:00.000Z",
    ...partial,
  } as SupportProgram;
}

const thisYear = new Date().getFullYear();
const member = (p: Partial<SupportMatchProfile> = {}): SupportMatchProfile => ({
  ageGroup: "60s",
  birthYear: thisYear - 63,
  region: "jeonnam",
  employmentStatus: "retired_seeking",
  householdTraits: ["none"],
  ...p,
});

// 나이(0~120) 20 + 지역 20 + 취업상태 20 — 예전 계산으로는 60점 높음
const base = { targetAgeMin: 0, targetAgeMax: 120, regionScope: "jeonnam" as const, employmentStatusTargets: ["retired_seeking" as const] };

test("일반 제도는 그대로(60점 높음)", () => {
  const d = evaluateSupportEligibilitySync(program({ ...base, title: "전남 구직자 자격증 취득지원" }), member(), []);
  assert.equal(d.score, 60);
  assert.equal(d.grade, "HIGH");
  assert.ok(!d.checkRequiredConditions.some((c) => c.startsWith("대상 조건")));
});

test("묻지 않는 집단(북한이탈주민) 전용 제도는 크게 내리고 확인 필요", () => {
  const d = evaluateSupportEligibilitySync(
    program({ ...base, title: "북한이탈주민 취업역량 강화 교육비 지원", targetDescription: "취업을 위하여 학원 수강을 희망하는 북한이탈주민" }),
    member(),
    [],
  );
  assert.equal(d.score, 20);
  assert.equal(d.grade, "CHECK_REQUIRED");
  assert.ok(d.checkRequiredConditions.includes("대상 조건(북한이탈주민)"));
  // 감점은 근거(화면의 "맞은 조건")에 넣지 않는다
  assert.ok(d.reasons.every((r) => r.score > 0));
});

test("감점 뒤 35~39점이어도 대상을 모르면 중간이 아니라 확인 필요", () => {
  const d = evaluateSupportEligibilitySync(
    program({
      title: "자활근로(기초, 차상위)",
      targetAgeGroups: ["60s"],
      regionScope: "jeonnam",
      employmentStatusTargets: ["retired_seeking"],
      relatedJobCategories: ["logistics_driver"],
      relatedQualificationCodes: ["Q1"],
    }),
    member({ desiredJobCategories: ["logistics_driver"], heldQualifications: ["Q1"] }),
    [],
  );
  // 연령대 15 + 지역 20 + 취업상태 20 + 직종 10 + 자격 10 - 40 = 35 → 등급 계산만으로는 중간
  assert.equal(d.score, 35);
  assert.equal(d.grade, "CHECK_REQUIRED");
  assert.ok(d.checkRequiredConditions.includes("대상 조건(기초생활수급·차상위)"));
});

test("해당 항목을 고른 회원에게는 점수를 더하되 확인 필요로 남긴다(답만으로 충족이라 단정하지 않는다)", () => {
  const d = evaluateSupportEligibilitySync(
    program({ ...base, title: "자활참여자 자립능력(자격증 취득) 지원", targetDescription: "자활사업 참여자 중 자격증을 취득하려고 하는 자" }),
    member({ householdTraits: ["basic_livelihood"] }),
    [],
  );
  // 60 + 15 — 예전엔 75점 높음(기초수급이라고만 답해도 "자활사업 참여자 전용"까지 충족)
  assert.equal(d.score, 75);
  assert.equal(d.grade, "CHECK_REQUIRED");
  assert.ok(d.checkRequiredConditions.includes("대상 조건(기초생활수급·차상위 · 본인 해당 여부 확인)"));
  assert.ok(!d.matchedConditions.some((c) => c.startsWith("대상 조건")));
  assert.ok(d.reasons.some((r) => r.ruleKey === "special_target" && r.score > 0));
});

test("장애라고 답해도 사업주 대상 제도(장애인 고용촉진장려금)는 개인에게 감점", () => {
  const d = evaluateSupportEligibilitySync(
    program({
      ...base,
      title: "장애인 고용촉진장려금 지원",
      targetDescription: "○ 장애인을 고용한 도내 상시근로자수 5인 ~ 50인 미만 최저임금법에 의한 최저 임금이상을 지급한 사업주(고용보험법에 따른 고용보험에 가입한 장애인)",
    }),
    member({ householdTraits: ["disability"] }),
    [],
  );
  assert.equal(d.score, 20);
  assert.equal(d.grade, "CHECK_REQUIRED");
  assert.ok(d.checkRequiredConditions.includes("대상 조건(사업주·기업)"));
  assert.ok(!d.reasons.some((r) => r.ruleKey === "special_target"));
});

test("원래 낮음이던 한정 제도는 대상 조건 때문에 확인 필요로 올라가지 않는다", () => {
  // 지역만 맞음(20) · 다른 확인 필요 없음 → 원래 낮음
  const lowBase = { regionScope: "jeonnam" as const, employmentStatusTargets: ["employed" as const] };
  const general = evaluateSupportEligibilitySync(program({ ...lowBase, title: "전남 재직자 교육" }), member(), []);
  assert.equal(general.grade, "LOW");
  const special = evaluateSupportEligibilitySync(program({ ...lowBase, title: "북한이탈주민 재직자 교육" }), member(), []);
  assert.equal(special.grade, "LOW");
  assert.equal(special.score, 0);
  // 화면 안내용으로는 대상 조건을 남긴다
  assert.ok(special.checkRequiredConditions.includes("대상 조건(북한이탈주민)"));
});

test("원래 확인 필요이던 한정 제도는 확인 필요 그대로", () => {
  const d = evaluateSupportEligibilitySync(
    program({ regionScope: "jeonnam", incomeCondition: "중위소득 50% 이하", title: "북한이탈주민 정착 지원" }),
    member(),
    [],
  );
  assert.equal(d.grade, "CHECK_REQUIRED");
});

test("한부모라고 답했어도 다른 집단(북한이탈주민) 전용 제도는 그대로 내린다", () => {
  const d = evaluateSupportEligibilitySync(
    program({ ...base, title: "북한이탈주민 자격증 취득 지원" }),
    member({ householdTraits: ["single_parent"] }),
    [],
  );
  assert.equal(d.grade, "CHECK_REQUIRED");
  assert.equal(d.score, 20);
});

test("지역은 지역 목록(target_regions)을 먼저 본다: 통합특별시 제도는 광주 · 전남 회원 둘 다 지역 일치(12-10)", () => {
  const merged = program({ regionScope: "jeonnam", targetRegions: ["gwangju", "jeonnam"] });
  const district = program({ regionScope: "gwangju", targetRegions: ["gwangju"] });
  const has = (p: SupportProgram, region: SupportMatchProfile["region"]) =>
    evaluateSupportEligibilitySync(p, member({ region }), []).reasons.some((r) => r.ruleKey === "region_match");
  assert.equal(has(merged, "gwangju"), true);
  assert.equal(has(merged, "jeonnam"), true);
  assert.equal(has(merged, "seoul"), false);
  assert.equal(has(district, "gwangju"), true);
  assert.equal(has(district, "jeonnam"), false);
  assert.ok(evaluateSupportEligibilitySync(district, member({ region: "jeonnam" }), []).missingConditions.includes("거주지역 조건"));
});
