import { test } from "node:test";
import assert from "node:assert/strict";
import type { ExperienceBankItem } from "@/types";
import {
  MAX_COVER_QUESTIONS,
  canMakeDraft,
  charCountText,
  coverSavePayload,
  experiencePool,
  initialExperiencePick,
  recommendCoverTemplate,
  reviewLines,
  templateQuestions,
  toggleQuestionPick,
  writtenCount,
} from "./cover-letter-view";

const CODES = ["GENERAL", "MIDLIFE", "CARE_WELFARE"];
const rec = (occupationName: string, totalScore: number, occupationCategory?: string) => ({ occupationName, occupationCategory, totalScore });

test("recommendCoverTemplate: 진단이 없으면 추천하지 않는다", () => {
  assert.equal(recommendCoverTemplate(undefined, CODES), null);
  assert.equal(recommendCoverTemplate([], CODES), null);
});

test("recommendCoverTemplate: 점수 1등이 돌봄 · 복지면 복지 · 돌봄 양식", () => {
  assert.equal(recommendCoverTemplate([rec("사무행정", 70, "사무"), rec("요양보호사", 90, "돌봄")], CODES), "CARE_WELFARE");
  assert.equal(recommendCoverTemplate([rec("재가복지센터 사회복지사", 80, "복지")], CODES), "CARE_WELFARE");
  // 분류가 비어 있어도 이름으로
  assert.equal(recommendCoverTemplate([rec("요양원 생활지원사", 80)], CODES), "CARE_WELFARE");
});

test("recommendCoverTemplate: 그 밖의 직업은 중장년 재취업 양식", () => {
  assert.equal(recommendCoverTemplate([rec("요양보호사", 60, "돌봄"), rec("사무행정", 88, "사무")], CODES), "MIDLIFE");
});

test("recommendCoverTemplate: 그 양식이 지금 없으면 추천하지 않는다", () => {
  assert.equal(recommendCoverTemplate([rec("요양보호사", 90, "돌봄")], ["GENERAL", "MIDLIFE"]), null);
  assert.equal(recommendCoverTemplate([rec("사무행정", 90, "사무")], ["GENERAL"]), null);
});

test("initialExperiencePick: ?exp= 가 내 경험이면 그것만, 아니면 전부", () => {
  assert.deepEqual(initialExperiencePick(["a", "b"], "b"), ["b"]);
  assert.deepEqual(initialExperiencePick(["a", "b"], "zzz"), ["a", "b"]);
  assert.deepEqual(initialExperiencePick(["a", "b"], undefined), ["a", "b"]);
  assert.deepEqual(initialExperiencePick([], "a"), []);
});

const q = (questionType: string) => ({ questionType, question: `${questionType}?`, characterLimit: 1000 });

test("templateQuestions: 최대 6개까지", () => {
  const many = ["A", "B", "C", "D", "E", "F", "G"].map(q);
  assert.equal(templateQuestions(many).length, MAX_COVER_QUESTIONS);
  assert.equal(templateQuestions(many.slice(0, 3)).length, 3);
});

test("toggleQuestionPick: 담겨 있으면 빼고, 없으면 끝에 더한다. 꽉 차면 그대로", () => {
  const list = [q("A"), q("B")];
  assert.deepEqual(toggleQuestionPick(list, q("A")).map((x) => x.questionType), ["B"]);
  assert.deepEqual(toggleQuestionPick(list, q("C")).map((x) => x.questionType), ["A", "B", "C"]);
  const full = ["A", "B", "C", "D", "E", "F"].map(q);
  assert.equal(toggleQuestionPick(full, q("G")), full);
  // 꽉 차도 빼기는 된다
  assert.equal(toggleQuestionPick(full, q("A")).length, 5);
});

const exp = (id: string): ExperienceBankItem => ({ id, userId: "u", title: id, skills: [], relatedOccupations: [], createdAt: "", updatedAt: "" });

test("experiencePool: 고른 것만, 기록이 없으면 전부, 지운 경험은 빠진다", () => {
  const bank = [exp("a"), exp("b"), exp("c")];
  assert.deepEqual(experiencePool(bank, ["b", "gone"]).map((e) => e.id), ["b"]);
  assert.deepEqual(experiencePool(bank, []).map((e) => e.id), ["a", "b", "c"]);
  assert.deepEqual(experiencePool(bank, undefined).map((e) => e.id), ["a", "b", "c"]);
});

test("canMakeDraft: 재료가 있는데 다 뺐을 때만 막는다", () => {
  assert.equal(canMakeDraft(0, 0), true);
  assert.equal(canMakeDraft(2, 1), true);
  assert.equal(canMakeDraft(2, 0), false);
});

test("reviewLines: 잘한 점 먼저, 고칠 점 다음. 빈 말은 뺀다", () => {
  const lines = reviewLines({
    strengths: ["분량이 알맞아요", " "],
    improvements: [
      { section: "MOTIVATION", comment: "숫자를 넣어 보세요", severity: "suggestion" },
      { section: "MOTIVATION", comment: "", severity: "info" },
    ],
  });
  assert.deepEqual(lines, [
    { good: true, text: "분량이 알맞아요" },
    { good: false, text: "숫자를 넣어 보세요" },
  ]);
});

test("writtenCount: 공백만 쓴 문항은 세지 않는다", () => {
  assert.equal(writtenCount([{ content: "가" }, { content: "  " }, {}]), 1);
});

test("charCountText: 제한이 있으면 / 제한", () => {
  assert.equal(charCountText(1234, 1500), "1,234 / 1,500자");
  assert.equal(charCountText(12), "12자");
});

test("coverSavePayload: 문항 id 는 넣지 않고 순서는 비면 자리로", () => {
  const p = coverSavePayload("cl1", "제목", [
    { questionType: "MOTIVATION", question: "왜?", content: "답", characterLimit: 1000, orderIndex: 0 },
    { questionType: "CUSTOM", question: "직접", content: undefined as unknown as string, orderIndex: undefined as unknown as number },
  ]);
  assert.deepEqual(p, {
    coverLetter: { id: "cl1", title: "제목" },
    sections: [
      { questionType: "MOTIVATION", question: "왜?", content: "답", characterLimit: 1000, orderIndex: 0 },
      { questionType: "CUSTOM", question: "직접", content: "", characterLimit: undefined, orderIndex: 1 },
    ],
  });
});
