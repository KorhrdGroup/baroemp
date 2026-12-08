import { test } from "node:test";
import assert from "node:assert/strict";
import { channelLabel, pathChainLabel, screenLabel } from "./labels";
import { POINT_NAME } from "../points/labels";

test("화면 경로 → 한글, 아이디는 묶고 모르는 경로는 첫 단계로", () => {
  assert.equal(screenLabel("/"), "홈");
  assert.equal(screenLabel("/jobs/:id"), "공고 상세");
  assert.equal(screenLabel("/assessment/result/:id"), "진단 결과");
  assert.equal(screenLabel("/resume/:id/edit"), "이력서 쓰기");
  assert.equal(screenLabel("/mypage/points"), POINT_NAME);
  assert.equal(screenLabel("/something/new"), "/something");
});

test("경로 사슬", () => {
  assert.equal(pathChainLabel("/ > /benefits > /jobs/:id"), "홈 → 지원금찾기 → 공고 상세");
});

test("유입 경로 이름", () => {
  assert.equal(channelLabel(null), "직접 들어옴");
  assert.equal(channelLabel("(direct)"), "직접 들어옴");
  assert.equal(channelLabel("instagram"), "인스타그램");
  assert.equal(channelLabel("newsletter"), "newsletter");
});
