import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_CERTS, CERT_GROUPS, MAX_CERT_PICK, isCertName, normalizeCertNames, searchCerts } from "./cert-list";

test("자격증 목록은 82개 · 15분류 · 이름이 겹치지 않는다", () => {
  assert.equal(ALL_CERTS.length, 82);
  assert.equal(CERT_GROUPS.length, 15);
  assert.equal(new Set(ALL_CERTS).size, 82);
  for (const c of ALL_CERTS) assert.ok(c.length > 0 && c.length <= 60, c);
});

test("목록에 있는 이름만 받는다", () => {
  assert.equal(isCertName("심리상담사"), true);
  assert.equal(isCertName(" 바리스타 "), true);
  assert.equal(isCertName("조향사[향수디자이너]"), true);
  assert.equal(isCertName("정보처리기사"), false);
  assert.equal(isCertName(""), false);
  assert.equal(isCertName(undefined), false);
  assert.equal(isCertName(3), false);
});

test("찾기 — 띄어쓰기 무시 · 분류 유지 · 없으면 빈 목록", () => {
  const r = searchCerts("심리 상담");
  assert.ok(r.every((g) => g.certs.every((c) => c.includes("심리상담"))));
  assert.ok(r.some((g) => g.label === "심리상담"));
  assert.ok(r.some((g) => g.label === "독서" && g.certs.includes("독서심리상담사")));
  assert.equal(searchCerts("esg")[0].certs.length, 2);
  assert.deepEqual(searchCerts("없는자격증"), []);
  assert.equal(searchCerts("").length, 15);
});

test("자격증 여러 개 — 1~10개 · 목록에 있는 이름만 · 겹치면 하나로(순서 유지)", () => {
  assert.deepEqual(normalizeCertNames(["바리스타", " 심리상담사 ", "바리스타"]), ["바리스타", "심리상담사"]);
  assert.equal(normalizeCertNames([]), null);
  assert.equal(normalizeCertNames("바리스타"), null);
  assert.equal(normalizeCertNames(["바리스타", "정보처리기사"]), null);
  assert.equal(normalizeCertNames([3]), null);
  assert.equal(normalizeCertNames(ALL_CERTS.slice(0, MAX_CERT_PICK))?.length, 10);
  assert.equal(normalizeCertNames(ALL_CERTS.slice(0, MAX_CERT_PICK + 1)), null);
});
