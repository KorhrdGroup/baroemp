import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveStatsTab, resolveUsageSource, statsHref } from "./tabs";

test("옛 주소(?tab=assessment)는 서비스별 > 직업진단으로", () => {
  assert.deepEqual(resolveStatsTab("assessment"), { tab: "services", sub: "assessment" });
  assert.deepEqual(resolveStatsTab("jobs"), { tab: "services", sub: "jobs" });
  assert.deepEqual(resolveStatsTab("services", "resume"), { tab: "services", sub: "resume" });
  assert.deepEqual(resolveStatsTab("services", "nope"), { tab: "services", sub: "assessment" });
  assert.deepEqual(resolveStatsTab("sales"), { tab: "sales", sub: "assessment" });
  assert.deepEqual(resolveStatsTab(undefined), { tab: "members", sub: "assessment" });
});

test("웹/앱 버튼: 모르는 값은 전체, 주소에는 이용 패턴 탭에서만 붙는다", () => {
  assert.equal(resolveUsageSource("app"), "app");
  assert.equal(resolveUsageSource("web"), "web");
  assert.equal(resolveUsageSource("app_ios"), "app_ios");
  assert.equal(resolveUsageSource("ios"), "all");
  assert.equal(resolveUsageSource(undefined), "all");
  assert.equal(statsHref("patterns", 30, undefined, "app"), "/admin/stats?tab=patterns&src=app&period=30");
  assert.equal(statsHref("patterns", 30, undefined, "all"), "/admin/stats?tab=patterns&period=30");
  assert.equal(statsHref("sales", 7, "resume", "app"), "/admin/stats?tab=sales&period=7");
  assert.equal(statsHref("services", 7, "resume"), "/admin/stats?tab=services&sub=resume&period=7");
});
