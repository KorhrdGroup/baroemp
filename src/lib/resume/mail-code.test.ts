import { test } from "node:test";
import assert from "node:assert/strict";
import { hashMailCode, mailCodeMatches, makeMailCode } from "./mail-code";
import { officeMailCodeUrl, resumeMailRecipient } from "./resume-mail";

test("확인 번호: 6자리 숫자", () => {
  for (let i = 0; i < 50; i++) assert.match(makeMailCode(), /^\d{6}$/);
});

test("확인 번호: 같은 회원 · 메일 · 번호만 맞다", () => {
  const base = { code: "012345", userId: "u1", email: "me@naver.com" };
  const h = hashMailCode(base, "secret");
  assert.equal(mailCodeMatches(base, h, "secret"), true);
  assert.equal(mailCodeMatches({ ...base, code: " 012 345 " }, h, "secret"), true);
  assert.equal(mailCodeMatches({ ...base, email: "ME@naver.com" }, h, "secret"), true);
  assert.equal(mailCodeMatches({ ...base, code: "012346" }, h, "secret"), false);
  assert.equal(mailCodeMatches({ ...base, userId: "u2" }, h, "secret"), false);
  assert.equal(mailCodeMatches({ ...base, email: "you@naver.com" }, h, "secret"), false);
  assert.equal(mailCodeMatches({ ...base, code: "abc" }, h, "secret"), false);
  assert.equal(mailCodeMatches(base, h, "other"), false);
});

test("받는 주소: 확인한 메일이 먼저", () => {
  assert.equal(resumeMailRecipient({ email: "kk@social.baroemp.app", mailEmail: "me@daum.net" }), "me@daum.net");
  assert.equal(resumeMailRecipient({ email: "a@gmail.com", mailEmail: "me@daum.net" }), "me@daum.net");
  assert.equal(resumeMailRecipient({ email: "a@gmail.com" }), null);
  assert.equal(resumeMailRecipient({ email: "p01@member.baroemp.app" }), null);
});

test("오피스 확인 번호 통로", () => {
  assert.equal(officeMailCodeUrl({ OFFICE_BARO_POINTS_URL: "https://office.test/api/hakjeom/baro-points" }), "https://office.test/api/baro/mail-code");
  assert.equal(officeMailCodeUrl({}), null);
});
