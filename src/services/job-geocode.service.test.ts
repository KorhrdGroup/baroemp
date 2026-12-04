import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyKakaoError, parseKakaoAddress, trimAddress } from "./job-geocode.service";

test("도로명 주소 뒤 층 · 건물 이름을 뗀다", () => {
  assert.equal(trimAddress("서울특별시 강동구 천호대로176길 10 2층"), "서울특별시 강동구 천호대로176길 10");
  assert.equal(trimAddress("부산광역시 강서구 대저로 183 1층 MBTT"), "부산광역시 강서구 대저로 183");
  assert.equal(trimAddress("경기도 고양시 일산동구 성석로 4 자유로마트"), "경기도 고양시 일산동구 성석로 4");
  assert.equal(trimAddress("경상남도 창원시 마산회원구 봉암공단1길 31-3 봉암동 471-9"), "경상남도 창원시 마산회원구 봉암공단1길 31-3");
});

test("뗄 게 없으면 null", () => {
  assert.equal(trimAddress("인천광역시 부평구 주부토로 206"), null);
  assert.equal(trimAddress("서울특별시 강남구"), null);
});

test("지번 주소는 번지까지", () => {
  assert.equal(trimAddress("충청남도 예산군 예산읍 산성리 123-4 2층"), "충청남도 예산군 예산읍 산성리 123-4");
});

test("카카오 응답에서 좌표와 맞춘 종류를 꺼낸다", () => {
  assert.deepEqual(parseKakaoAddress({ documents: [{ x: "127.1234", y: "37.5", address_type: "ROAD_ADDR" }] }), {
    lat: 37.5,
    lng: 127.1234,
    matchType: "ROAD_ADDR",
  });
  assert.deepEqual(parseKakaoAddress({ documents: [{ x: "127", y: "37" }] }), { lat: 37, lng: 127, matchType: null });
});

test("결과가 없거나 한국 밖 좌표면 null", () => {
  assert.equal(parseKakaoAddress({ documents: [] }), null);
  assert.equal(parseKakaoAddress(null), null);
  assert.equal(parseKakaoAddress({ documents: [{ x: "0", y: "0" }] }), null);
  assert.equal(parseKakaoAddress({ documents: [{ x: "abc", y: "37" }] }), null);
});

test("카카오 한도 초과는 400 으로 와도 못 찾음이 아니라 한도 초과로 본다", () => {
  assert.equal(classifyKakaoError(400, '{"code":-10,"msg":"API limit has been exceeded."}'), "throttle");
  assert.equal(classifyKakaoError(400, '{"errorType":"RequestThrottled","message":"..."}'), "throttle");
  assert.equal(classifyKakaoError(429, ""), "throttle");
});

test("키 문제는 멈춤, 정체를 모르는 오류는 error(하루 뒤 다시)", () => {
  assert.equal(classifyKakaoError(401, ""), "stop");
  assert.equal(classifyKakaoError(403, '{"errorType":"NotAuthorizedError"}'), "stop");
  assert.equal(classifyKakaoError(400, '{"errorType":"InvalidArgument","message":"query is empty"}'), "error");
  assert.equal(classifyKakaoError(500, ""), "error");
  // 한도와 비슷한 낱말이 들어간 입력 오류 · 서버 오류는 한도 초과가 아니다.
  assert.equal(classifyKakaoError(400, '{"errorType":"InvalidArgument","message":"query length exceeds limit"}'), "error");
  assert.equal(classifyKakaoError(400, '{"message":"size is more than max limit"}'), "error");
  assert.equal(classifyKakaoError(503, '{"code":-10,"msg":"API limit has been exceeded."}'), "error");
  assert.equal(classifyKakaoError(400, '{"code":-100}'), "error");
});
