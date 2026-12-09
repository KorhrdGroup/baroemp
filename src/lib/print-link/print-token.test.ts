import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { PRINT_TOKEN_TTL_MS, createPrintToken, ownsPrintTarget, verifyPrintToken } from "./print-token";

const key = createHmac("sha256", "test-secret").update("baro-print-link/v1").digest();
const otherKey = createHmac("sha256", "other-secret").update("baro-print-link/v1").digest();
const now = Date.UTC(2026, 11, 9, 3, 0, 0);
const resumeId = "6f1c2a3b-0000-4000-8000-000000000001";
const userId = "a1b2c3d4-0000-4000-8000-000000000002";

test("인쇄 토큰: 만들고 확인하면 종류 · 문서 · 회원 · 만료(10분)가 그대로 나온다", () => {
  const token = createPrintToken({ kind: "resume", id: resumeId, userId }, key, now);
  const r = verifyPrintToken(token, key, now + 1000);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.payload, { kind: "resume", id: resumeId, userId, expiresAt: Math.floor((now + PRINT_TOKEN_TTL_MS) / 1000) * 1000 });
  assert.equal(PRINT_TOKEN_TTL_MS, 10 * 60 * 1000);

  const c = verifyPrintToken(createPrintToken({ kind: "cover-letter", id: resumeId, userId }, key, now), key, now);
  assert.equal(c.ok && c.payload.kind, "cover-letter");
});

test("인쇄 토큰: 개인정보 없이 id 만 담는다(주소에 그대로 남는 값)", () => {
  const token = createPrintToken({ kind: "resume", id: resumeId, userId }, key, now);
  const body = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
  assert.deepEqual(Object.keys(body).sort(), ["e", "i", "k", "u"]);
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/); // 주소에 그대로 넣어도 되는 글자만
});

test("인쇄 토큰: 10분이 지나면 만료", () => {
  const token = createPrintToken({ kind: "resume", id: resumeId, userId }, key, now);
  assert.equal(verifyPrintToken(token, key, now + PRINT_TOKEN_TTL_MS - 1000).ok, true);
  assert.deepEqual(verifyPrintToken(token, key, now + PRINT_TOKEN_TTL_MS), { ok: false, reason: "expired" });
  assert.deepEqual(verifyPrintToken(token, key, now + 60 * 60 * 1000), { ok: false, reason: "expired" });
});

test("인쇄 토큰: 다른 키로 서명한 토큰은 받지 않는다", () => {
  const token = createPrintToken({ kind: "resume", id: resumeId, userId }, otherKey, now);
  assert.deepEqual(verifyPrintToken(token, key, now), { ok: false, reason: "bad-signature" });
});

test("인쇄 토큰: 내용(회원 · 문서 · 만료)을 바꾸거나 서명을 바꾸면 받지 않는다", () => {
  const token = createPrintToken({ kind: "resume", id: resumeId, userId }, key, now);
  const [body, mac] = token.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  const forge = (p: object) => `${Buffer.from(JSON.stringify(p)).toString("base64url")}.${mac}`;

  assert.deepEqual(verifyPrintToken(forge({ ...payload, u: "someone-else" }), key, now), { ok: false, reason: "bad-signature" });
  assert.deepEqual(verifyPrintToken(forge({ ...payload, i: "another-resume" }), key, now), { ok: false, reason: "bad-signature" });
  assert.deepEqual(verifyPrintToken(forge({ ...payload, e: payload.e + 86400 }), key, now), { ok: false, reason: "bad-signature" });
  assert.deepEqual(verifyPrintToken(forge({ ...payload, k: "c" }), key, now), { ok: false, reason: "bad-signature" });
  const flipped = mac.slice(0, -1) + (mac.endsWith("A") ? "B" : "A");
  assert.deepEqual(verifyPrintToken(`${body}.${flipped}`, key, now), { ok: false, reason: "bad-signature" });
  assert.deepEqual(verifyPrintToken(`${body}.`, key, now), { ok: false, reason: "malformed" });
});

test("인쇄 토큰: 모양이 틀린 값", () => {
  for (const bad of ["", "abc", "a.b.c", ".", "x".repeat(700)]) {
    const r = verifyPrintToken(bad, key, now);
    assert.equal(r.ok, false, bad.slice(0, 20));
  }
  // 서명은 맞지만 안쪽 값이 이상한 경우(종류 없음 · id 모양 틀림)
  const signed = (p: object) => {
    const body = Buffer.from(JSON.stringify(p)).toString("base64url");
    return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
  };
  const exp = Math.floor(now / 1000) + 600;
  assert.deepEqual(verifyPrintToken(signed({ k: "x", i: resumeId, u: userId, e: exp }), key, now), { ok: false, reason: "malformed" });
  assert.deepEqual(verifyPrintToken(signed({ k: "r", i: "../etc", u: userId, e: exp }), key, now), { ok: false, reason: "malformed" });
  assert.deepEqual(verifyPrintToken(signed({ k: "r", i: resumeId, u: userId, e: "later" }), key, now), { ok: false, reason: "malformed" });
  assert.equal(verifyPrintToken(signed({ k: "r", i: resumeId, u: userId, e: exp }), key, now).ok, true);
});

test("인쇄 토큰: 다른 회원의 문서 · 지운 문서는 그리지 않는다(ownsPrintTarget)", () => {
  const r = verifyPrintToken(createPrintToken({ kind: "resume", id: resumeId, userId }, key, now), key, now);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(ownsPrintTarget(r.payload, { userId }), true);
  assert.equal(ownsPrintTarget(r.payload, { userId: "a1b2c3d4-0000-4000-8000-000000000999" }), false);
  assert.equal(ownsPrintTarget(r.payload, null), false);
  assert.equal(ownsPrintTarget(r.payload, undefined), false);
});

test("인쇄 토큰: 주소에 넣을 수 없는 id 로는 만들지 않는다", () => {
  assert.throws(() => createPrintToken({ kind: "resume", id: "a/b", userId }, key, now));
  assert.throws(() => createPrintToken({ kind: "resume", id: resumeId, userId: "" }, key, now));
});
