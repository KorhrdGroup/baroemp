import { test } from "node:test";
import assert from "node:assert/strict";
import { stripUnconsentedSensitiveTraits } from "./sensitive-consent";

test("stripUnconsentedSensitiveTraits: 동의 기록이 없으면 장애만 뺀다", () => {
  assert.deepEqual(
    stripUnconsentedSensitiveTraits({
      householdTraits: ["single_parent", "disability"],
    }),
    {
      householdTraits: ["single_parent"],
    },
  );
  const agreed = {
    householdTraits: ["disability"],
    sensitiveConsentAt: "2026-12-11T00:00:00Z",
  };
  assert.deepEqual(stripUnconsentedSensitiveTraits(agreed), agreed);
  const plain = { householdTraits: ["veteran"] };
  assert.equal(stripUnconsentedSensitiveTraits(plain), plain);
  assert.deepEqual(stripUnconsentedSensitiveTraits({ birthYear: 1965 }), {
    birthYear: 1965,
  });
});

test("stripUnconsentedSensitiveTraits: 날짜가 아닌 동의 기록은 동의로 보지 않고, 장애를 풀면 동의 시각도 지운다", () => {
  assert.deepEqual(
    stripUnconsentedSensitiveTraits({
      householdTraits: ["disability"],
      sensitiveConsentAt: "yes",
    }),
    {
      householdTraits: [],
    },
  );
  assert.deepEqual(
    stripUnconsentedSensitiveTraits({
      householdTraits: ["veteran"],
      sensitiveConsentAt: "2026-12-11T00:00:00Z",
    }),
    {
      householdTraits: ["veteran"],
    },
  );
  assert.deepEqual(
    stripUnconsentedSensitiveTraits({
      birthYear: 1965,
      sensitiveConsentAt: "2026-12-11T00:00:00Z",
    }),
    { birthYear: 1965 },
  );
});
