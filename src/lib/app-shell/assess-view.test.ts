import { test } from "node:test";
import assert from "node:assert/strict";
import type { OccupationRecommendation } from "@/types";
import {
  ASSESS_QUICK,
  appAssessResult,
  assessJobsHref,
  assessStageView,
  assessStartHref,
  assessTone,
  consultAboutHref,
  prefillFieldAnswer,
  withCopula,
} from "./assess-view";

const rec = (o: Partial<OccupationRecommendation> & { occupationId: string }): OccupationRecommendation => ({
  occupationName: o.occupationId,
  totalScore: 80,
  dimensionFitScore: 70,
  conditionFitScore: 70,
  entryFeasibilityScore: 70,
  experienceUtilizationScore: 70,
  readinessScore: 70,
  grade: "잘 맞아요",
  reasons: [],
  risks: [],
  missingConditions: [],
  requiredQualifications: [],
  recommendedContentIds: [],
  readinessProjection: [],
  ...o,
});

test("assessStartHref: 빠른 고르기는 field 를 싣는다", () => {
  assert.equal(assessStartHref(), "/assessment/ai");
  assert.equal(assessStartHref("복지/돌봄"), "/assessment/ai?field=%EB%B3%B5%EC%A7%80%2F%EB%8F%8C%EB%B4%84");
  assert.equal(ASSESS_QUICK.length, 6);
});

test("prefillFieldAnswer: 가장 오래 한 일 문항의 같은 글 선택지", () => {
  const qs = [
    { id: "age", orderIndex: 0, answerType: "SINGLE", options: [{ id: "a1", optionText: "50대" }] },
    { id: "field", orderIndex: 6, answerType: "SINGLE", options: [{ id: "f1", optionText: "사무/행정" }, { id: "f2", optionText: "복지/돌봄" }] },
  ];
  assert.deepEqual(prefillFieldAnswer(qs, "복지/돌봄"), { questionId: "field", optionId: "f2" });
  assert.equal(prefillFieldAnswer(qs, "없는 분야"), null);
  assert.equal(prefillFieldAnswer(qs, undefined), null);
  assert.equal(prefillFieldAnswer(qs.slice(0, 1), "복지/돌봄"), null);
});

test("assessStageView: 고정 문항 중에는 맞춤 질문 수로 셈한다", () => {
  const v = assessStageView({ fixedCount: 5, followups: [], followupCount: 10, inFollowup: false, index: 2 });
  assert.equal(v.stage, 0);
  assert.equal(v.nth, 3);
  assert.equal(v.inStage, 5);
  assert.deepEqual(
    v.segments.map((s) => [s.done, s.total]),
    [
      [3, 5],
      [0, 8],
      [0, 2],
    ],
  );
});

test("assessStageView: 맞춤 질문 · 마무리", () => {
  const followups = [{ section: "ai" }, { section: "ai" }, { section: "ai" }, { section: "required" }, { section: "required" }];
  const a = assessStageView({ fixedCount: 5, followups, followupCount: 10, inFollowup: true, index: 1 });
  assert.equal(a.stage, 1);
  assert.equal(a.nth, 2);
  assert.equal(a.inStage, 3);
  assert.deepEqual(a.segments[0], { label: "기본 정보", done: 5, total: 5 });
  const b = assessStageView({ fixedCount: 5, followups, followupCount: 10, inFollowup: true, index: 4 });
  assert.equal(b.stage, 2);
  assert.equal(b.nth, 2);
  assert.equal(b.inStage, 2);
  assert.equal(b.segments[1].done, 3);
});

test("withCopula: 받침에 따라 예요 · 이에요", () => {
  assert.equal(withCopula("요양보호사"), "요양보호사예요");
  assert.equal(withCopula("시설 경비원"), "시설 경비원이에요");
  assert.equal(withCopula("서비스직(매장관리)"), "서비스직(매장관리)예요");
  assert.equal(withCopula("판매직(매장 판매원)"), "판매직(매장 판매원)이에요");
  assert.equal(withCopula("조리사(보조)"), "조리사(보조)예요");
  assert.equal(withCopula("ABC"), "ABC이에요");
});

test("assessTone: 등급 → 색", () => {
  assert.equal(assessTone("매우 잘 맞아요"), "great");
  assert.equal(assessTone("잘 맞아요"), "good");
  assert.equal(assessTone("도전해볼 만해요"), "fair");
  assert.equal(assessTone("준비가 더 필요해요"), "fair");
});

test("assessJobsHref · consultAboutHref", () => {
  assert.equal(assessJobsHref("서비스직(매장관리)", 3), "/jobs?keyword=%EB%A7%A4%EC%9E%A5%EA%B4%80%EB%A6%AC");
  assert.equal(assessJobsHref("요양보호사", 0), "/jobs?keyword=%EC%9A%94%EC%96%91%EB%B3%B4%ED%98%B8%EC%82%AC&region=all");
  assert.equal(consultAboutHref("사회복지사 2급"), "/consulting?about=%EC%82%AC%ED%9A%8C%EB%B3%B5%EC%A7%80%EC%82%AC+2%EA%B8%89");
});

test("appAssessResult: 지금 셋 · 준비 둘, 준비는 성향 적합도 순", () => {
  const recs = [
    rec({ occupationId: "a", totalScore: 90, grade: "매우 잘 맞아요", reasons: ["r1", "r2", "r3"], jobCategoryCode: "550100" }),
    rec({ occupationId: "b" }),
    rec({ occupationId: "c" }),
    rec({ occupationId: "d" }),
    rec({
      occupationId: "s1",
      dimensionFitScore: 60,
      requiredQualifications: ["사회복지사 2급", "운전면허(우대)"],
      missingConditions: ["사회복지사 2급", "운전면허(우대)"],
      readinessProjection: [{ contentId: "c1", contentTitle: "사회복지사 2급 과정", projectedScore: 80 }],
    }),
    rec({ occupationId: "s2", dimensionFitScore: 75, requiredQualifications: ["요양보호사"], missingConditions: ["요양보호사"] }),
    rec({ occupationId: "s3", dimensionFitScore: 50, requiredQualifications: ["조리기능사"], missingConditions: ["조리기능사"] }),
  ];
  const { ready, later } = appAssessResult(recs, { a: { total: 4 } });
  assert.deepEqual(ready.map((r) => r.occupationId), ["a", "b", "c"]);
  assert.deepEqual(ready[0].why, ["r1", "r2"]);
  assert.equal(ready[0].tone, "great");
  assert.equal(ready[0].jobCount, 4);
  assert.equal(ready[0].jobsHref, "/jobs?keyword=a");
  assert.equal(ready[1].jobsHref, "/jobs?keyword=b&region=all");
  assert.deepEqual(later.map((r) => r.occupationId), ["s2", "s1"]);
  assert.deepEqual(later[1].missing, ["사회복지사 2급"]);
  assert.deepEqual(later[1].course, { contentId: "c1", title: "사회복지사 2급 과정" });
  assert.equal(later[1].consultHref, consultAboutHref("사회복지사 2급"));
  assert.equal(later[0].course, undefined);
});

test("appAssessResult: 우대 자격만 없으면 지금 지원 가능 쪽", () => {
  const { ready, later } = appAssessResult([rec({ occupationId: "x", requiredQualifications: ["운전면허(우대)"], missingConditions: ["운전면허(우대)"] })], {});
  assert.equal(ready.length, 1);
  assert.equal(later.length, 0);
});
