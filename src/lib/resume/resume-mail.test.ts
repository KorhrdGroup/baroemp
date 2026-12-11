import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedPdfRequest, officeResumeMailUrl, resumeMailRecipient } from "./resume-mail";

test("받는 주소: 번호로 확인한 메일 > 소셜이 확인한 메일, 로그인 메일 · 가짜 주소는 없음", () => {
  assert.equal(resumeMailRecipient({ mailEmail: "new@daum.net", providerEmail: "old@kakao.com" }), "new@daum.net");
  // 로그인 메일은 확인되지 않은 값이라 쓰지 않는다(번호로 확인한 메일 · 소셜이 확인한 메일만)
  assert.equal(resumeMailRecipient({ email: " me@naver.com " }), null);
  assert.equal(resumeMailRecipient({ mailEmail: " me@naver.com " }), "me@naver.com");
  assert.equal(resumeMailRecipient({ mailEmail: "abc@privaterelay.appleid.com" }), "abc@privaterelay.appleid.com");
  assert.equal(resumeMailRecipient({ email: "demo@baro.local" }), null);
  assert.equal(resumeMailRecipient({ email: "a@b.com, c@d.com" }), null);
  assert.equal(resumeMailRecipient(undefined), null);
  // 소셜 · 휴대폰 가입의 합성 주소는 메일을 받지 못한다 → 소셜이 준 메일, 없으면 없음
  assert.equal(resumeMailRecipient({ email: "kk123@social.baroemp.app", providerEmail: "me@kakao.com" }), "me@kakao.com");
  assert.equal(resumeMailRecipient({ email: "kk123@social.baroemp.app" }), null);
  assert.equal(resumeMailRecipient({ email: "p0101234@member.baroemp.app" }), null);
});

test("오피스 주소: 따로 적은 것 > 교육포인트 주소와 같은 곳 > 없음", () => {
  assert.equal(officeResumeMailUrl({ OFFICE_RESUME_MAIL_URL: "https://x.test/a" }), "https://x.test/a");
  assert.equal(officeResumeMailUrl({ OFFICE_BARO_POINTS_URL: "https://office.test/api/hakjeom/baro-points" }), "https://office.test/api/baro/resume-mail");
  assert.equal(officeResumeMailUrl({ OFFICE_BARO_POINTS_URL: "not a url" }), null);
  assert.equal(officeResumeMailUrl({}), null);
});

test("서버 크롬이 부를 수 있는 곳: 인쇄 화면 · 글꼴 · 우리 저장소만", () => {
  const o = { printOrigin: "https://pdf.job24.co.kr", supabaseUrl: "https://abc.supabase.co" };
  assert.equal(isAllowedPdfRequest("https://pdf.job24.co.kr/_next/static/x.js", o), true);
  assert.equal(isAllowedPdfRequest("https://cdn.jsdelivr.net/gh/orioncactus/pretendard/x.css", o), true);
  assert.equal(isAllowedPdfRequest("https://fonts.gstatic.com/s/notosanskr/a.woff2", o), true);
  assert.equal(isAllowedPdfRequest("https://abc.supabase.co/storage/v1/object/public/photos/a.jpg", o), true);
  assert.equal(isAllowedPdfRequest("https://abc.supabase.co/rest/v1/users", o), false);
  assert.equal(isAllowedPdfRequest("https://evil.example/slow.jpg", o), false);
  assert.equal(isAllowedPdfRequest("http://169.254.169.254/latest", o), false);
  assert.equal(isAllowedPdfRequest("data:image/png;base64,AAAA", o), true);
});
