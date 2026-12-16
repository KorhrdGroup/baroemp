import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_STORE_URL, installStoreOf, isLinkBot, storeUrl } from "./store-links";

const touch = { utmSource: "instagram", utmCampaign: "12월 행사", capturedAt: "2026-12-16T00:00:00.000Z" };

test("기기에 맞는 스토어", () => {
  assert.equal(installStoreOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"), "ios");
  assert.equal(installStoreOf("Mozilla/5.0 (Linux; Android 15; SM-S921N)"), "android");
  assert.equal(installStoreOf("Mozilla/5.0 (Windows NT 10.0)"), "web");
  assert.equal(installStoreOf(null), "web");
});

test("미리보기 로봇은 세지 않는다", () => {
  assert.equal(isLinkBot("facebookexternalhit/1.1; kakaotalk-scrap/1.0"), true);
  assert.equal(isLinkBot("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isLinkBot("Mozilla/5.0 (Linux; Android 13; CUBOT P80)"), false);
  assert.equal(isLinkBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) KAKAOTALK 11"), false);
});

test("앱스토어: 제공자 번호가 있을 때만 캠페인을 붙인다", () => {
  assert.equal(storeUrl("ios", touch), APP_STORE_URL);
  const url = new URL(storeUrl("ios", touch, "123")!);
  assert.equal(url.searchParams.get("ct"), "instagram-12월 행사");
  assert.equal(url.searchParams.get("pt"), "123");
  assert.equal(storeUrl("ios", null, "123"), APP_STORE_URL);
  assert.equal(storeUrl("web", touch), null);
});
