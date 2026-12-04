import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOpportunities } from "./sales-opportunities";

test("관심 회원 · 영업 대상 · 공고 수, 영업 대상 많은 순", () => {
  const t = buildOpportunities(
    [
      { requiredQualifications: ["요양보호사"], missingQualifications: ["요양보호사"] },
      { requiredQualifications: ["요양보호사"], missingQualifications: [] },
      { requiredQualifications: ["사회복지사 2급"], missingQualifications: ["사회복지사 2급"] },
      { requiredQualifications: [], missingQualifications: [] },
    ],
    [{ name: "요양보호사", openJobs: 15574, avgMonthlySalary: 2300447, refreshedAt: "" }],
  );
  assert.deepEqual(
    t.rows.map((r) => [r.name, r.interested, r.targets, r.openJobs]),
    [
      ["요양보호사", 2, 1, "15,574건"],
      ["사회복지사 2급", 1, 1, "준비 중"],
    ],
  );
  assert.equal(t.rows[0].salary, "230만 원");
  assert.equal(t.rows[1].salary, "-");
  assert.equal(t.rows[0].href, "/admin/sales-leads?course=" + encodeURIComponent("요양보호사"));
});

test("영업 대상 수가 같으면 관심 회원 많은 순, 한 사람이 같은 자격을 두 번 갖고 있어도 한 번만 센다", () => {
  const t = buildOpportunities(
    [
      { requiredQualifications: ["A", "A"], missingQualifications: ["A"] },
      { requiredQualifications: ["B"], missingQualifications: ["B"] },
      { requiredQualifications: ["B"], missingQualifications: [] },
    ],
    null,
  );
  assert.deepEqual(
    t.rows.map((r) => [r.name, r.interested, r.targets]),
    [
      ["B", 2, 1],
      ["A", 1, 1],
    ],
  );
  assert.equal(t.rows[0].openJobs, "준비 중");
});
