import { test } from "node:test";
import assert from "node:assert/strict";
import { CRAWLER_JOBS_PATH, crawlerJobsRoute } from "./crawler-jobs";

const YETI = "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)";
const GOOGLE = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const DAUM = "Mozilla/5.0 (compatible; Daum/4.1; +http://cs.daum.net/faq/15/4118.html?faqId=28966)";
const PEOPLE = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 11.0.0",
  "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.9.1)",
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 BaroJobApp/1.0",
];

test("검색 로봇이 /jobs 를 열면 자리표시 없는 화면을 준다", () => {
  for (const ua of [YETI, GOOGLE, DAUM]) {
    assert.deepEqual(crawlerJobsRoute("/jobs", ua), { type: "rewrite", pathname: CRAWLER_JOBS_PATH });
  }
});

test("사람(컴퓨터 · 카카오톡 · 네이버 앱 · 바로취업 앱)과 UA 없는 요청은 원래 화면 그대로", () => {
  for (const ua of [...PEOPLE, null, ""]) assert.equal(crawlerJobsRoute("/jobs", ua), null);
});

test("로봇이어도 다른 화면은 건드리지 않는다", () => {
  for (const p of ["/", "/jobs/map", "/jobs/abc", "/benefits"]) assert.equal(crawlerJobsRoute(p, YETI), null);
});

test("안쪽 주소를 직접 열면 누구든 /jobs 로 보낸다", () => {
  for (const ua of [YETI, PEOPLE[0], null]) {
    assert.deepEqual(crawlerJobsRoute(CRAWLER_JOBS_PATH, ua), { type: "redirect", pathname: "/jobs" });
  }
});
