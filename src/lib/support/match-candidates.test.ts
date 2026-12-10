import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupportProgram } from "@/types";
import {
  SUPPORT_MATCH_VALUE_LIMIT,
  canScoreForProfile,
  isOpenForProfile,
  supportNotEndedOrFilter,
  supportRegionOrFilter,
  supportRegionStatus,
  supportScoreOrFilter,
} from "./match-candidates";
import { CAREER_RELEVANCE_THRESHOLD } from "./career-relevance";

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
    careerRelevanceScore: 50,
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

test("관련도 기준(웹 · 앱 사용자 화면과 같은 값) 미만은 후보에서 뺀다 — 지역 + 나이만 맞는 체육시설 감면 등", () => {
  const me = { ageGroup: "50s" as const, region: "seoul" as const };
  const gym = program({ title: "체육시설 이용요금 감면", regionScope: "seoul", targetAgeGroups: ["50s"], targetRegions: ["seoul"] });
  assert.equal(isOpenForProfile({ ...gym, careerRelevanceScore: 0 }, me, NOW), false);
  assert.equal(isOpenForProfile({ ...gym, careerRelevanceScore: undefined }, me, NOW), false, "점수 없음 = 0점");
  assert.equal(isOpenForProfile({ ...gym, careerRelevanceScore: CAREER_RELEVANCE_THRESHOLD - 1 }, me, NOW), false);
  assert.equal(isOpenForProfile({ ...gym, careerRelevanceScore: CAREER_RELEVANCE_THRESHOLD }, me, NOW), true);
});

test("태그는 '#' 유무를 빼고 비교한다(회원 행동 태그 '#교육지원관심' ↔ 보강 태그 '교육지원관심')", () => {
  assert.equal(canScoreForProfile(program({ tags: ["교육지원관심"] }), { interestTags: ["#교육지원관심"] }), true);
  assert.equal(canScoreForProfile(program({ tags: ["#중장년"] }), { interestTags: ["중장년"] }), true);
  assert.equal(canScoreForProfile(program({ tags: ["청년"] }), { interestTags: ["#중장년"] }), false);
  // DB 거르기: '#' 뗀 꼴과 붙은 꼴 둘 다 묻는다
  assert.equal(
    supportScoreOrFilter({ interestTags: ["#교육지원관심", "교육지원관심"] }),
    'tags.cs."[\\"교육지원관심\\"]",tags.cs."[\\"#교육지원관심\\"]"',
  );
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
  // 태그 하나에 '#' 없는 꼴 · 붙은 꼴 두 조건
  assert.equal(or.split("tags.cs.").length - 1, SUPPORT_MATCH_VALUE_LIMIT * 2);
});

test("지역 · 마감 조건 문자열", () => {
  assert.equal(supportRegionOrFilter({}), null);
  assert.equal(
    supportRegionOrFilter({ region: "seoul" }),
    'region_scope.is.null,region_scope.eq.national,region_scope.eq."seoul",target_regions.cs."[\\"seoul\\"]"',
  );
  assert.equal(supportNotEndedOrFilter(NOW), `application_end_at.is.null,application_end_at.gte."${NOW}"`);
});

test("광주 · 전남 통합특별시 제도: 대표 지역이 전남이어도 지역 목록에 광주가 있으면 광주 회원에게 열린다(12-10)", () => {
  const merged = { regionScope: "jeonnam", targetRegions: ["gwangju", "jeonnam"] } as Pick<SupportProgram, "regionScope" | "targetRegions">;
  assert.equal(supportRegionStatus(merged, "gwangju"), "match");
  assert.equal(supportRegionStatus(merged, "jeonnam"), "match");
  assert.equal(supportRegionStatus(merged, "seoul"), "mismatch");
  // 광주 자치구 제도는 광주만
  const district = { regionScope: "gwangju", targetRegions: ["gwangju"] } as Pick<SupportProgram, "regionScope" | "targetRegions">;
  assert.equal(supportRegionStatus(district, "jeonnam"), "mismatch");
  // 목록이 비면 대표 지역으로, 전국 · 모름
  assert.equal(supportRegionStatus({ regionScope: "busan", targetRegions: [] }, "busan"), "match");
  assert.equal(supportRegionStatus({ regionScope: "national", targetRegions: [] }, "busan"), "national");
  assert.equal(supportRegionStatus({ regionScope: undefined, targetRegions: [] }, "busan"), "open");
  assert.equal(supportRegionStatus({ regionScope: "busan", targetRegions: [] }, undefined), "unknown");
});
