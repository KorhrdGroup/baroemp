import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupportProgram } from "@/types";
import {
  SUPPORT_MATCH_VALUE_LIMIT,
  canScoreForProfile,
  isOpenForProfile,
  supportNotEndedOrFilter,
  supportRegionOrFilter,
  supportScoreOrFilter,
} from "./match-candidates";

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
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  } as SupportProgram;
}

const NOW = "2026-12-09T00:00:00.000Z";

test("지금 신청할 수 있는 개인 대상만 후보: 마감 · 비게시 · 기업 전용 · 다른 지역은 뺀다", () => {
  const me = { region: "seoul" as const };
  assert.equal(isOpenForProfile(program({}), me, NOW), true);
  assert.equal(isOpenForProfile(program({ applicationEndAt: "2026-12-01T00:00:00.000Z" }), me, NOW), false, "마감 지남");
  assert.equal(isOpenForProfile(program({ applicationEndAt: "2026-12-31T00:00:00.000Z" }), me, NOW), true);
  assert.equal(isOpenForProfile(program({ status: "draft" }), me, NOW), false);
  assert.equal(isOpenForProfile(program({ isActive: false }), me, NOW), false);
  assert.equal(isOpenForProfile(program({ audience: "business" }), me, NOW), false);
  assert.equal(isOpenForProfile(program({ regionScope: "busan" }), me, NOW), false, "다른 지역");
  assert.equal(isOpenForProfile(program({ regionScope: "national" }), me, NOW), true);
  assert.equal(isOpenForProfile(program({ regionScope: "seoul" }), me, NOW), true);
  assert.equal(isOpenForProfile(program({ regionScope: "busan" }), {}, NOW), true, "회원 지역 모르면 지역으로 안 거름");
});

test("매칭 엔진이 점수를 줄 수 있는(하나라도 겹치는) 것만 후보", () => {
  const me = { ageGroup: "30s" as const, region: "seoul" as const, desiredJobCategories: ["it"], interestTags: ["youth"] };
  assert.equal(canScoreForProfile(program({}), me), false);
  assert.equal(canScoreForProfile(program({ targetAgeGroups: ["30s"] }), me), true);
  assert.equal(canScoreForProfile(program({ targetRegions: ["seoul"] }), me), true);
  assert.equal(canScoreForProfile(program({ relatedJobCategories: ["it"] }), me), true);
  assert.equal(canScoreForProfile(program({ tags: ["youth"] }), me), true);
  assert.equal(canScoreForProfile(program({ targetAgeGroups: ["20s"], tags: ["senior"] }), me), false);
});

test("DB 거르기: jsonb 포함(cs) 조건을 따옴표로 감싸 괄호 · 쉼표가 있어도 안 깨진다", () => {
  assert.equal(
    supportScoreOrFilter({ ageGroup: "30s", region: "seoul", desiredJobCategories: ["a(b),c"], interestTags: [] }),
    'target_age_groups.cs."[\\"30s\\"]",target_regions.cs."[\\"seoul\\"]",related_job_categories.cs."[\\"a(b),c\\"]"',
  );
});

test("겹칠 값이 하나도 없으면 후보 없음(null)", () => {
  assert.equal(supportScoreOrFilter({}), null);
  assert.equal(supportScoreOrFilter({ desiredJobCategories: [], interestTags: [] }), null);
});

test("값이 많아도 조건 하나에 상한까지만 넣는다", () => {
  const many = Array.from({ length: 50 }, (_, i) => `t${i}`);
  const or = supportScoreOrFilter({ interestTags: many })!;
  assert.equal(or.split("tags.cs.").length - 1, SUPPORT_MATCH_VALUE_LIMIT);
});

test("지역 · 마감 조건 문자열", () => {
  assert.equal(supportRegionOrFilter({}), null);
  assert.equal(supportRegionOrFilter({ region: "seoul" }), 'region_scope.is.null,region_scope.eq.national,region_scope.eq."seoul"');
  assert.equal(supportNotEndedOrFilter(NOW), `application_end_at.is.null,application_end_at.gte."${NOW}"`);
});
