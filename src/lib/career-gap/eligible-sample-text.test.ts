import { test } from "node:test";
import assert from "node:assert/strict";
import { crmEligibleJobText, eligibleSamplePrefix } from "./eligible-sample-text";

test("첨삭 카드: 표본 수가 있으면 '최근 공고 N건 중', 없으면 예전 문구(빈 머리말)", () => {
  assert.equal(eligibleSamplePrefix(1000), "최근 공고 1,000건 중 ");
  assert.equal(eligibleSamplePrefix(312), "최근 공고 312건 중 ");
  assert.equal(eligibleSamplePrefix(undefined), "");
  assert.equal(eligibleSamplePrefix(0), "");
});

test("관리자 CRM: 표본에서 센 분석은 표본 상한을 밝히고, 옛 분석은 예전 문구", () => {
  assert.equal(crmEligibleJobText(42, 1000), "최근 공고(최대 1,000건) 중 지원가능 42건");
  assert.equal(crmEligibleJobText(42, undefined), "현재 지원가능공고 42건");
});
