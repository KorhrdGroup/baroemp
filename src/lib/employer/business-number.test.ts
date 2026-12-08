import { test } from "node:test";
import assert from "node:assert/strict";
import { formatBusinessNumber, isValidBusinessNumber, normalizeBusinessNumber } from "./business-number";

test("하이픈 · 공백을 지우고 10자리만 받는다", () => {
  assert.equal(normalizeBusinessNumber("220-81-62517"), "2208162517");
  assert.equal(normalizeBusinessNumber(" 220 81 62517 "), "2208162517");
  assert.equal(normalizeBusinessNumber("220-81-6251"), null);
  assert.equal(normalizeBusinessNumber("abc"), null);
});

test("국세청 검증식(가중치 1,3,7,1,3,7,1,3,5)으로 끝자리를 확인한다", () => {
  assert.equal(isValidBusinessNumber("2208162517"), true);
  assert.equal(isValidBusinessNumber("2208162518"), false);
  assert.equal(isValidBusinessNumber("0000000000"), true);
  assert.equal(isValidBusinessNumber("123"), false);
});

test("3-2-5 로 끊어 보여준다", () => {
  assert.equal(formatBusinessNumber("2208162517"), "220-81-62517");
});
