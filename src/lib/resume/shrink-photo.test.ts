import { test } from "node:test";
import assert from "node:assert/strict";
import { fitWithin } from "./shrink-photo";

test("증명사진 줄이기: 긴 쪽을 900px 로, 비율은 그대로", () => {
  assert.deepEqual(fitWithin(3024, 4032), { width: 675, height: 900 });
  assert.deepEqual(fitWithin(4032, 3024), { width: 900, height: 675 });
  assert.deepEqual(fitWithin(600, 800), { width: 600, height: 800 });
  assert.deepEqual(fitWithin(1, 5000), { width: 1, height: 900 });
});
