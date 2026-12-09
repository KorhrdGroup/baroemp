import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONSULT_TOPIC_MAX,
  buildConsultTopic,
  consultChannelLabel,
  consultPrefill,
  consultReady,
  formatPhoneTyping,
  isMobilePhoneTyped,
  toggleConsultTopic,
} from "./consult-view";

test("formatPhoneTyping: 숫자만 받아 하이픈을 넣는다", () => {
  assert.equal(formatPhoneTyping("010"), "010");
  assert.equal(formatPhoneTyping("0101234"), "010-1234");
  assert.equal(formatPhoneTyping("01012345678"), "010-1234-5678");
  assert.equal(formatPhoneTyping("010-123-4567"), "010-123-4567");
  assert.equal(formatPhoneTyping("010 1234 5678 99"), "010-1234-5678");
});

test("isMobilePhoneTyped: 휴대폰 번호를 끝까지 적었는지", () => {
  assert.equal(isMobilePhoneTyped("010-1234-5678"), true);
  assert.equal(isMobilePhoneTyped("01012345678"), true);
  assert.equal(isMobilePhoneTyped("010-1234-567"), false);
  assert.equal(isMobilePhoneTyped("02-123-4567"), false);
});

test("consultPrefill: about 이 있으면 자격증 칩과 내용을 채운다", () => {
  assert.deepEqual(consultPrefill(undefined), { topics: [], memo: "" });
  assert.deepEqual(consultPrefill("  "), { topics: [], memo: "" });
  assert.deepEqual(consultPrefill("요양보호사"), { topics: ["자격증 · 교육"], memo: "요양보호사 준비를 상담받고 싶어요. " });
});

test("toggleConsultTopic: 칩 차례를 지킨다", () => {
  assert.deepEqual(toggleConsultTopic([], "이력서 · 면접"), ["이력서 · 면접"]);
  assert.deepEqual(toggleConsultTopic(["이력서 · 면접"], "나에게 맞는 직업"), ["나에게 맞는 직업", "이력서 · 면접"]);
  assert.deepEqual(toggleConsultTopic(["나에게 맞는 직업", "이력서 · 면접"], "나에게 맞는 직업"), ["이력서 · 면접"]);
});

test("buildConsultTopic: 칩은 앞 한 줄, 내용은 아래", () => {
  assert.equal(buildConsultTopic([], ""), "");
  assert.equal(buildConsultTopic([], "  경력 20년  "), "경력 20년");
  assert.equal(buildConsultTopic(["자격증 · 교육", "나에게 맞는 직업"], ""), "궁금한 것: 나에게 맞는 직업, 자격증 · 교육");
  assert.equal(buildConsultTopic(["자격증 · 교육"], "요양보호사 준비"), "궁금한 것: 자격증 · 교육\n\n요양보호사 준비");
  assert.equal(buildConsultTopic(["없는 칩"], ""), "");
  assert.equal(buildConsultTopic([], "가".repeat(3000)).length, CONSULT_TOPIC_MAX);
});

test("consultReady: 이름 · 휴대폰 · (칩 또는 내용)", () => {
  const base = { name: "홍길동", phone: "010-1234-5678", topics: ["이력서 · 면접"], memo: "" };
  assert.equal(consultReady(base), true);
  assert.equal(consultReady({ ...base, name: " " }), false);
  assert.equal(consultReady({ ...base, name: "가".repeat(51) }), false);
  assert.equal(consultReady({ ...base, phone: "010-12" }), false);
  assert.equal(consultReady({ ...base, topics: [] }), false);
  assert.equal(consultReady({ ...base, topics: [], memo: "상담받고 싶어요" }), true);
});

test("consultChannelLabel: 서버 값 → 말", () => {
  assert.equal(consultChannelLabel("in_person"), "방문 상담");
  assert.equal(consultChannelLabel("모름"), "전화 상담");
});
