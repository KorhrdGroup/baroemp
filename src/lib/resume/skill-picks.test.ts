import assert from "node:assert/strict";
import { test } from "node:test";
import { SKILL_PICKS, suggestSkillPicks } from "./skill-picks";

test("답한 것이 없으면 아무것도 고르지 않는다", () => {
  assert.deepEqual(suggestSkillPicks({}), []);
  assert.deepEqual(suggestSkillPicks({ canDrive: false, jobNames: [undefined], qualificationNames: [] }), []);
});

test("운전 가능 · 희망 직종 · 보유 자격에서 고르고, 목록 순서로 돌려준다", () => {
  assert.deepEqual(suggestSkillPicks({ canDrive: true }), ["운전 · 배송"]);
  assert.deepEqual(suggestSkillPicks({ jobNames: ["요양보호사"], qualificationNames: ["1종 보통 운전면허", "한식조리기능사"] }), ["운전 · 배송", "조리 · 주방", "돌봄 · 간병"]);
  assert.deepEqual(suggestSkillPicks({ jobNames: ["사무보조"], qualificationNames: ["컴퓨터활용능력 2급"] }), ["사무 · 문서 작성", "컴퓨터 활용"]);
});

test("고른 것은 모두 버튼 목록에 있는 이름이다", () => {
  const all = suggestSkillPicks({ canDrive: true, jobNames: ["고객 상담 판매 물류 청소 시설 경비"], qualificationNames: [] });
  assert.ok(all.every((p) => SKILL_PICKS.includes(p)));
});
