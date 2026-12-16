import { test } from "node:test";
import assert from "node:assert/strict";
import { channelFromReferrer, isSignupSource } from "./channels";
import { readAcquisitionCookiesServer, readTouch } from "./acquisition-cookies";

const visit = (url: string, referer: string | null = null) => {
  const u = new URL(url, "https://www.job24.co.kr");
  return readTouch({ params: u.searchParams, pathname: u.pathname, referer, host: "www.job24.co.kr", now: new Date("2026-12-16T00:00:00Z") });
};

test("앞 사이트로 경로를 알아낸다", () => {
  const at = (r: string) => channelFromReferrer(r, "www.job24.co.kr")?.source ?? null;
  assert.equal(at("https://search.naver.com/search.naver?query=abc"), "naver");
  assert.equal(at("https://m.blog.naver.com/x/1"), "naver_cafe");
  assert.equal(at("https://mail.naver.com/v2"), "email");
  assert.equal(at("https://www.google.co.kr/"), "google");
  assert.equal(at("https://play.google.com/store"), "app_store");
  assert.equal(at("https://l.instagram.com/"), "instagram");
  assert.equal(at("https://www.example.com/a"), "example.com");
  assert.equal(at("https://google.evil.com/"), "google.evil.com");
});

test("우리 사이트 · 로그인 화면 · 개발 주소는 유입이 아니다", () => {
  for (const r of ["https://www.job24.co.kr/", "https://pdf.job24.co.kr/", "https://kauth.kakao.com/", "https://nid.naver.com/", "https://logins.daum.net/", "http://localhost:3001/", "http://127.0.0.1/", "android-app://com.x", "엉뚱한 값"])
    assert.equal(channelFromReferrer(r, "www.job24.co.kr"), null, r);
});

test("꼬리표가 앞 사이트보다 먼저다", () => {
  const r = visit("/assessment?utm_source=instagram&utm_campaign=12월", "https://search.naver.com/");
  assert.equal(r?.tagged, true);
  assert.equal(r?.touch.utmSource, "instagram");
  assert.equal(r?.touch.utmCampaign, "12월");
  assert.equal(r?.touch.referrer, "search.naver.com");
  assert.equal(visit("/?gclid=1")?.touch.utmSource, "google");
  assert.equal(visit("/?n_ad=1")?.touch.utmMedium, "cpc");
  assert.equal(visit("/", "https://search.naver.com/")?.tagged, false);
  assert.equal(visit("/"), null);
  const ad = visit("/?utm_campaign=a&gclid=1", "https://www.google.com/");
  assert.equal(ad?.tagged, true);
  assert.equal(ad?.touch.utmSource, "google");
  assert.equal(ad?.touch.utmCampaign, "a");
  assert.equal(visit("/?utm_source="), null);
  assert.equal(visit("/?utm_campaign=a"), null);
  assert.equal(visit("/?utm_campaign=a", "https://search.naver.com/")?.tagged, false);
  assert.equal(visit("/auth/callback/kakao?utm_source=x"), null);
});

test("쿠키: 고쳐진 값은 버리거나 다듬는다", () => {
  const read = (v: string) => readAcquisitionCookiesServer(() => v).lastTouch;
  assert.equal(read("{"), null);
  assert.equal(read("null"), null);
  assert.equal(read('{"utmSource":"a","capturedAt":"x"}'), null);
  const ok = read(JSON.stringify({ utmSource: "a".repeat(500), utmMedium: 3, capturedAt: "2026-12-16T00:00:00.000Z" }));
  assert.equal(ok?.utmSource?.length, 100);
  assert.equal(ok?.utmMedium, undefined);
});

test("가입 질문: 정해진 답만 받는다", () => {
  assert.equal(isSignupSource("naver"), true);
  assert.equal(isSignupSource("<script>"), false);
  assert.equal(isSignupSource(undefined), false);
});
