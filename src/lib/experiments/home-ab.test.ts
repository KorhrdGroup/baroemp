import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME_AB_VARIANT_PATTERN, homeAbShareOfB, homeAbShown, homeAbVariantLabel, nextHomeAbCookie } from "./home-ab";

test("비율: 없거나 이상하면 0(꺼짐), 100 위는 100", () => {
  assert.equal(homeAbShareOfB(undefined), 0);
  assert.equal(homeAbShareOfB(""), 0);
  assert.equal(homeAbShareOfB("abc"), 0);
  assert.equal(homeAbShareOfB("-5"), 0);
  assert.equal(homeAbShareOfB("50"), 50);
  assert.equal(homeAbShareOfB("150"), 100);
});

test("켜져 있으면 처음 온 사람만 비율대로 뽑고, 뽑힌 사람은 그대로", () => {
  assert.equal(nextHomeAbCookie(undefined, null, 50, () => 0.1), "b");
  assert.equal(nextHomeAbCookie(undefined, null, 50, () => 0.9), "a");
  assert.equal(nextHomeAbCookie("a", null, 50, () => 0.1), "keep");
  assert.equal(nextHomeAbCookie("b", null, 10, () => 0.9), "keep");
  // 이상한 값은 새로 뽑는다
  assert.equal(nextHomeAbCookie("zzz", null, 50, () => 0.1), "b");
});

test("꺼져 있으면 뽑지 않고, 전에 뽑힌 쿠키는 지운다", () => {
  assert.equal(nextHomeAbCookie(undefined, null, 0), "keep");
  assert.equal(nextHomeAbCookie("b", null, 0), null);
  assert.equal(nextHomeAbCookie("zzz", null, 0), null);
});

test("미리보기 ?ab= 는 꺼져 있어도 걸리고, clear 로 풀린다", () => {
  assert.equal(nextHomeAbCookie(undefined, "b", 0), "b-preview");
  assert.equal(nextHomeAbCookie("a", "b", 50), "b-preview");
  assert.equal(nextHomeAbCookie("b-preview", "b", 0), "keep");
  assert.equal(nextHomeAbCookie("b-preview", null, 0), "keep");
  assert.equal(nextHomeAbCookie("b-preview", "a", 0), "a-preview");
  assert.equal(nextHomeAbCookie("b-preview", "clear", 0), null);
  assert.equal(nextHomeAbCookie("b-preview", "clear", 50, () => 0.9), "a");
  // 미리보기가 아닐 때 clear 는 아무것도 안 바꾼다
  assert.equal(nextHomeAbCookie("a", "clear", 50), "keep");
});

test("보일 홈: 꺼져 있으면 미리보기만 따른다", () => {
  assert.equal(homeAbShown(undefined, 50), "b"); // 쿠키 없으면 기본 홈(12-11부터 B)
  assert.equal(homeAbShown("b", 50), "b");
  assert.equal(homeAbShown("a", 0), "b"); // 꺼지면 예전 그룹과 상관없이 기본 홈
  assert.equal(homeAbShown("b-preview", 0), "b");
  assert.equal(homeAbShown("a-preview", 50), "a");
});

test("기록 이름은 정해진 모양만", () => {
  assert.equal(homeAbVariantLabel("b"), "home:b");
  assert.equal(homeAbVariantLabel("b-preview"), "home:b-preview");
  assert.equal(homeAbVariantLabel("x"), undefined);
  assert.ok(HOME_AB_VARIANT_PATTERN.test("home:a"));
  assert.ok(HOME_AB_VARIANT_PATTERN.test("home:b-preview"));
  assert.ok(!HOME_AB_VARIANT_PATTERN.test("home:c"));
  assert.ok(!HOME_AB_VARIANT_PATTERN.test("home:b; drop"));
});
