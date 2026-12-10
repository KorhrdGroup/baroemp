import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasLocationConsent,
  isLocalLocationConsent,
  kstDay,
  locationConsentMode,
  locationUseKey,
  parseLocationUsePurpose,
  serverMayUseHere,
} from "./location-consent";

test("동의 자리: 회원이고 칸을 읽었으면 서버, 아니면 이 기기", () => {
  assert.equal(locationConsentMode({ signedIn: true, serverConsentAt: null }), "server");
  assert.equal(locationConsentMode({ signedIn: true, serverConsentAt: "2026-12-10T00:00:00Z" }), "server");
  assert.equal(locationConsentMode({ signedIn: true, serverConsentAt: undefined }), "local");
  assert.equal(locationConsentMode({ signedIn: false, serverConsentAt: undefined }), "local");
});

test("동의 여부: 서버는 시각 유무, 이 기기는 날짜로 읽히는 값만", () => {
  assert.equal(hasLocationConsent({ mode: "server", serverConsentAt: "2026-12-10T00:00:00Z", localValue: null }), true);
  assert.equal(hasLocationConsent({ mode: "server", serverConsentAt: null, localValue: "2026-12-10T00:00:00Z" }), false);
  assert.equal(hasLocationConsent({ mode: "local", serverConsentAt: null, localValue: "2026-12-10T00:00:00Z" }), true);
  assert.equal(hasLocationConsent({ mode: "local", serverConsentAt: "x", localValue: null }), false);
  assert.equal(isLocalLocationConsent("yes"), false);
  assert.equal(isLocalLocationConsent(""), false);
});

test("서버의 위치 쿠키 사용: 동의를 안 한(null) 회원만 막는다", () => {
  assert.equal(serverMayUseHere({ signedIn: true, locationConsentAt: null }), false);
  assert.equal(serverMayUseHere({ signedIn: true, locationConsentAt: "2026-12-10T00:00:00Z" }), true);
  assert.equal(serverMayUseHere({ signedIn: true, locationConsentAt: undefined }), true);
  assert.equal(serverMayUseHere({ signedIn: false, locationConsentAt: undefined }), true);
});

test("이용 기록: 용도는 허용 목록만, 하루 한 번 열쇠는 한국 날짜 기준", () => {
  assert.equal(parseLocationUsePurpose("near_jobs"), "near_jobs");
  assert.equal(parseLocationUsePurpose("job_map"), "job_map");
  assert.equal(parseLocationUsePurpose("37.5,127.0"), null);
  // UTC 15:00 = 한국 다음 날 00:00
  assert.equal(kstDay(new Date("2026-12-10T14:59:59Z")), "2026-12-10");
  assert.equal(kstDay(new Date("2026-12-10T15:00:00Z")), "2026-12-11");
  assert.equal(locationUseKey(null, "near_jobs", new Date()), null);
  assert.equal(locationUseKey("u:1", "near_jobs", new Date("2026-12-10T01:00:00Z")), "u:1|near_jobs|2026-12-10");
});
