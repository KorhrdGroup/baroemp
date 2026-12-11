import { test } from "node:test";
import assert from "node:assert/strict";
import { insightLink, tallyCategoryQualifications, visibleMarketRows } from "./job-insight";

test("직종 통계: 공고마다 한 번만 세고, 필수 · 우대만 세고, 많이 적힌 순", () => {
  const names = new Map([["drv", "1종 보통 운전면허"], ["fork", "지게차운전기능사"]]);
  const rows = tallyCategoryQualifications(
    [
      [{ requirementId: "drv", level: "REQUIRED" }, { requirementId: "drv", level: "PREFERRED" }],
      [{ requirementId: "drv", level: "PREFERRED" }, { requirementId: "fork", level: "MENTIONED" }],
      [{ requirementId: "fork", level: "PREFERRED" }],
      [{ requirementId: "other", level: "REQUIRED" }],
    ],
    names,
    { minRate: 10 },
  );
  assert.deepEqual(rows, [
    { name: "1종 보통 운전면허", rate: 50, requiredRate: 25 },
    { name: "지게차운전기능사", rate: 25, requiredRate: 0 },
  ]);
  assert.deepEqual(tallyCategoryQualifications([], names), []);
});

test("연결 단추: 사회복지 · 돌봄은 상담(자격 이름 미리 채움), 나머지는 직종별 다음 걸음", () => {
  assert.equal(insightLink("social_worker", undefined).href, `/consulting?about=${encodeURIComponent("사회복지사 2급")}`);
  assert.equal(insightLink("care_worker", "요양보호사 자격").label, "요양보호사 자격 과정 상담");
  assert.equal(insightLink("logistics_driver", "1종 보통 운전면허").href, "/benefits?start=1");
  assert.equal(insightLink("facility_cleaning", undefined).href, "/jobs?category=facility_cleaning");
  assert.equal(insightLink(undefined, undefined).href, "/assessment");
});

test("직종 통계 칸: 50% 미만은 빼고 많아야 2개", () => {
  const row = (name: string, rate: number) => ({ name, rate, requiredRate: 0 });
  assert.deepEqual(visibleMarketRows([row("a", 94), row("b", 72), row("c", 61), row("d", 21)]).map((r) => r.name), ["a", "b"]);
  assert.deepEqual(visibleMarketRows([row("a", 49), row("b", 21)]), []);
});

test("직종 코드(550102 등)를 묶음으로 바꿔 직종 이름 · 단추를 고른다", async () => {
  const { findJobCategoryGroup } = await import("./job-category-groups");
  assert.equal(findJobCategoryGroup("550102")?.key, "care_worker");
  assert.equal(findJobCategoryGroup("231100")?.key, "social_worker");
  assert.equal(findJobCategoryGroup("624102")?.key, "logistics_driver");
  assert.equal(findJobCategoryGroup("5501")?.key, "care_worker"); // 사장님 공고는 앞자리만
  assert.equal(findJobCategoryGroup("care_worker")?.label, "요양보호사");
  assert.equal(findJobCategoryGroup("999999"), undefined);
  assert.equal(findJobCategoryGroup(undefined), undefined);
  assert.equal(insightLink(findJobCategoryGroup("550102")?.key, undefined).href, `/consulting?about=${encodeURIComponent("요양보호사")}`);
});
