import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dropLowGrade,
  filterGroupsByGrade,
  kstMonthDay,
  matchedReasonLine,
  matchedReasonNames,
  splitAmountKey,
  supportBenefitText,
  supportPeriodLabel,
  supportRegionText,
  supportResultHeadline,
  supportTargetText,
  tidySourceText,
  visibleSupportCount,
} from "./support-view";

const NOW = new Date("2026-12-09T03:00:00Z");

test("금액 핵심: 만원 · 전액 · 무료만 떼고, 없으면 그대로", () => {
  assert.deepEqual(splitAmountKey("최대 300만원 지원"), { before: "최대 ", key: "300만원", after: " 지원" });
  assert.deepEqual(splitAmountKey("월 1,500,000만원"), { before: "월 ", key: "1,500,000만원", after: "" });
  assert.deepEqual(splitAmountKey("교육비 전액"), { before: "교육비 ", key: "전액", after: "" });
  assert.deepEqual(splitAmountKey("상담 제공"), { before: "상담 제공", after: "" });
});

test("신청기간: 끝나는 날 → MM.DD 마감(올해 아니면 연도), 모르면 원문, 없으면 상시", () => {
  assert.equal(supportPeriodLabel("2026.02.02~2026.12.31", undefined, NOW), "12.31 마감");
  assert.equal(supportPeriodLabel("2026. 1. 7. ~ 2026. 12. 10", undefined, NOW), "12.10 마감");
  assert.equal(supportPeriodLabel("연 1회 / 2025.07.15~2025.08.25", undefined, NOW), "2025.08.25 마감");
  assert.equal(supportPeriodLabel("상시신청", undefined, NOW), "상시신청");
  assert.equal(supportPeriodLabel(undefined, undefined, NOW), "상시");
  assert.equal(supportPeriodLabel("  ", undefined, NOW), "상시");
  // 동기화가 채운 끝 날짜가 먼저(한국 시간 기준 날짜)
  assert.equal(supportPeriodLabel("상시신청", "2026-12-30T15:30:00Z", NOW), "12.31 마감");
  assert.equal(supportPeriodLabel("상시신청", "not-a-date", NOW), "상시신청");
});

test("지역: 전국 · 기관과 같은 지역은 빼기 · 모르면 빼기", () => {
  assert.equal(supportRegionText("national", undefined, undefined), "전국");
  assert.equal(supportRegionText("seoul", "서울", "seoul"), undefined);
  assert.equal(supportRegionText("seoul", "서울", "busan"), "서울");
  assert.equal(supportRegionText(undefined, undefined, undefined), undefined);
  assert.equal(supportRegionText("unknown-code", undefined, undefined), "unknown-code");
});

test("맞은 조건 이름: 아는 근거만, 차례대로, 겹치면 한 번", () => {
  const r = (ruleKey: string) => ({ ruleKey, label: ruleKey, score: 1 });
  assert.deepEqual(matchedReasonNames([r("age_range"), r("region_national"), r("employment_status"), r("age_group"), r("x")]), [
    "취업 상태",
    "나이",
    "전국 대상",
  ]);
  assert.deepEqual(matchedReasonNames(undefined), []);
});

test("맞은 조건 한 줄: 한정 대상(회원 답으로만 맞춤)은 '맞아요'로 단정하지 않는다(웹 · 앱 같은 말)", () => {
  const r = (ruleKey: string, score = 1) => ({ ruleKey, label: ruleKey, score });
  // 대상은 조건 이름에 넣지 않는다
  assert.deepEqual(matchedReasonNames([r("age_range"), r("region_match"), r("special_target")]), ["지역", "나이"]);
  assert.deepEqual(matchedReasonLine([r("age_range"), r("region_match"), r("special_target")]), {
    names: ["지역", "나이"],
    tail: " 조건이 맞고, 답하신 대상에 해당할 수 있어요",
  });
  assert.deepEqual(matchedReasonLine([r("special_target")]), { names: [], tail: "답하신 대상에 해당할 수 있어요" });
  assert.deepEqual(matchedReasonLine([r("age_range")]), { names: ["나이"], tail: " 조건이 맞아요" });
  // 어드민 엔진의 감점 근거(같은 이름, 음수)는 "해당할 수 있어요"로 적지 않는다
  assert.deepEqual(matchedReasonLine([r("special_target", -40)]), { names: [], tail: "" });
  assert.deepEqual(matchedReasonLine(undefined), { names: [], tail: "" });
});

test("결과 머리: 높음 → 있음 → 확인 필요 순, 이름 없으면 빼기", () => {
  assert.deepEqual(supportResultHeadline("김영희", { HIGH: 2, MEDIUM: 1, CHECK_REQUIRED: 3, LOW: 0 }), { lead: "김영희님이 받을 가능성 높은", count: 2 });
  assert.deepEqual(supportResultHeadline(undefined, { HIGH: 0, MEDIUM: 4, CHECK_REQUIRED: 3, LOW: 0 }), { lead: "받을 가능성 있는", count: 4 });
  assert.deepEqual(supportResultHeadline("박", { HIGH: 0, MEDIUM: 0, CHECK_REQUIRED: 3, LOW: 0 }), { lead: "박님이 조건 확인이 필요한", count: 3 });
  // LOW 가 섞여도 머리 숫자는 세 칸 가운데 하나(전체 매칭 수가 아니다)
  assert.deepEqual(supportResultHeadline("박", { HIGH: 0, MEDIUM: 0, CHECK_REQUIRED: 2, LOW: 5 }), { lead: "박님이 조건 확인이 필요한", count: 2 });
  assert.equal(visibleSupportCount({ HIGH: 1, MEDIUM: 2, CHECK_REQUIRED: 3, LOW: 9 }), 6);
});

test("등급 거르기: 전체는 그대로, 등급이면 그 등급만 · 빈 묶음 빼기", () => {
  const groups = [
    { c: "a", items: [{ grade: "HIGH" as const }, { grade: "MEDIUM" as const }] },
    { c: "b", items: [{ grade: "MEDIUM" as const }] },
  ];
  assert.equal(filterGroupsByGrade(groups, "all").length, 2);
  assert.deepEqual(filterGroupsByGrade(groups, "HIGH"), [{ c: "a", items: [{ grade: "HIGH" }] }]);
  assert.deepEqual(filterGroupsByGrade(groups, "CHECK_REQUIRED"), []);
  // 거른 뒤 묶음을 많은 차례로 다시 세운다(같으면 원래 차례)
  const more = [
    { c: "a", items: [{ grade: "HIGH" as const }, { grade: "HIGH" as const }, { grade: "MEDIUM" as const }] },
    { c: "b", items: [{ grade: "MEDIUM" as const }, { grade: "MEDIUM" as const }] },
    { c: "d", items: [{ grade: "MEDIUM" as const }] },
  ];
  assert.deepEqual(filterGroupsByGrade(more, "MEDIUM").map((g) => g.c), ["b", "a", "d"]);
});

test("LOW 빼기: 카드 · 빈 묶음을 빼고 많은 차례로", () => {
  const groups = [
    { c: "a", items: [{ grade: "LOW" as const }, { grade: "LOW" as const }, { grade: "HIGH" as const }] },
    { c: "b", items: [{ grade: "MEDIUM" as const }, { grade: "CHECK_REQUIRED" as const }] },
    { c: "e", items: [{ grade: "LOW" as const }] },
  ];
  assert.deepEqual(dropLowGrade(groups), [
    { c: "b", items: [{ grade: "MEDIUM" }, { grade: "CHECK_REQUIRED" }] },
    { c: "a", items: [{ grade: "HIGH" }] },
  ]);
});

test("원문 다듬기 · 지원내용 · 지원대상", () => {
  assert.equal(tidySourceText("방문신청||직접입력"), "방문신청 · 직접입력");
  assert.equal(tidySourceText("청년정책팀/041-950-4542"), "청년정책팀 · 041-950-4542");
  assert.equal(supportBenefitText("같은 글", "같은 글", "300만원"), "300만원");
  assert.equal(supportBenefitText(undefined, "x", "300만원"), "300만원");
  assert.equal(supportBenefitText("다른 글", "x", "300만원"), "다른 글");
  assert.equal(supportTargetText("만 50세 이상", 1, 2, []), "만 50세 이상");
  assert.equal(supportTargetText(undefined, 50, undefined, ["구직 중"]), "만 50세 이상 · 구직 중");
  assert.equal(supportTargetText(undefined, undefined, undefined, []), undefined);
});

test("오늘 날짜(한국 시간)", () => {
  assert.equal(kstMonthDay(new Date("2026-12-08T16:00:00Z")), "12.09");
});
