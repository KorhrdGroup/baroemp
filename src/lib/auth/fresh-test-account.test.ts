import { test } from "node:test";
import assert from "node:assert/strict";
import { isFreshTestEmail } from "./fresh-test-account";

test("fresh 로 시작하는 @baro.local 만 첫 사용자 테스트 계정", () => {
  assert.equal(isFreshTestEmail("fresh@baro.local"), true);
  assert.equal(isFreshTestEmail("Fresh2@BARO.local "), true);
  assert.equal(isFreshTestEmail("fresh.jiwoo@baro.local"), true);
  assert.equal(isFreshTestEmail("korhrd@baro.local"), false);
  assert.equal(isFreshTestEmail("fresh@gmail.com"), false);
  assert.equal(isFreshTestEmail("fresh@baro.local.evil.com"), false);
  assert.equal(isFreshTestEmail("xfresh@baro.local"), false);
});
