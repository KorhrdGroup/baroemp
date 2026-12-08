import { test } from "node:test";
import assert from "node:assert/strict";
import { regionFromSido } from "./region-from-sido";

test("짧은 이름 · 긴 이름 · 특별자치 이름을 모두 받는다", () => {
  assert.equal(regionFromSido("서울"), "seoul");
  assert.equal(regionFromSido("서울특별시"), "seoul");
  assert.equal(regionFromSido("경기"), "gyeonggi");
  assert.equal(regionFromSido("강원특별자치도"), "gangwon");
  assert.equal(regionFromSido("전북특별자치도"), "jeonbuk");
  assert.equal(regionFromSido("전라남도"), "jeonnam");
  assert.equal(regionFromSido("충청북도"), "chungbuk");
  assert.equal(regionFromSido("경상남도"), "gyeongnam");
  assert.equal(regionFromSido("세종특별자치시"), "sejong");
  assert.equal(regionFromSido("제주특별자치도"), "jeju");
  assert.equal(regionFromSido("광주"), "gwangju");
  assert.equal(regionFromSido(""), null);
  assert.equal(regionFromSido("도쿄"), null);
});
