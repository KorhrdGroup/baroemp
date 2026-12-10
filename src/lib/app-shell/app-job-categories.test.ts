import { test } from "node:test";
import assert from "node:assert/strict";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { APP_JOB_CATEGORIES, appCategoryLabel, categoryKeyOfCode, isAppCategoryKey } from "./app-job-categories";

test("확정안 일곱 개 · 차례 · 이름", () => {
  assert.deepEqual(
    APP_JOB_CATEGORIES.map((c) => c.label),
    ["요양보호", "조리·주방", "미화·시설", "경비·보안", "배송·운전", "간호조무", "사무·행정"],
  );
});

test("앱 묶음 key 는 모두 웹 묶음에 있다(같은 코드 앞자리로 거른다)", () => {
  for (const c of APP_JOB_CATEGORIES) assert.ok(JOB_CATEGORY_GROUPS.some((g) => g.key === c.key), c.key);
});

test("이름: 앱 칸은 앱 이름, 앱에 없는 웹 묶음은 웹 이름, 모르면 없음", () => {
  assert.equal(appCategoryLabel("care_worker"), "요양보호");
  assert.equal(appCategoryLabel("social_worker"), "사회복지사");
  assert.equal(appCategoryLabel("550102"), undefined);
  assert.equal(isAppCategoryKey("cook"), true);
  assert.equal(isAppCategoryKey("childcare"), false);
});

test("6자리 코드 → 묶음 key(가장 긴 앞자리)", () => {
  assert.equal(categoryKeyOfCode("550102"), "care_worker");
  assert.equal(categoryKeyOfCode("531001"), "cook");
  assert.equal(categoryKeyOfCode("702100"), "facility_cleaning");
  assert.equal(categoryKeyOfCode("999999"), undefined);
  assert.equal(categoryKeyOfCode(null), undefined);
});

test("카드 직종 그림: 코드의 앱 묶음, 없으면 제목에서 짐작, 그래도 없으면 null", async () => {
  const { cardCategoryKey } = await import("./app-job-categories");
  assert.equal(cardCategoryKey("office_admin", "아무 제목"), "office_admin");
  assert.equal(cardCategoryKey(null, "마포 스타렉스 운행 기사 모집"), "logistics_driver");
  assert.equal(cardCategoryKey(undefined, "요양시설 요양보호사 모집"), "care_worker");
  assert.equal(cardCategoryKey(null, "지역아동센터 사회복지사 채용"), null);
});
