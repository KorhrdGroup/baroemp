import { test } from "node:test";
import assert from "node:assert/strict";
import { callNextChunk } from "./next-chunk";
import { classifySyncFailure } from "./sync-failure";

const NEXT = new URL("https://www.job24.co.kr/api/cron/sync-job-details?chain=3");

function fakeFetch(result: number | Error) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (url: URL | string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (result instanceof Error) throw result;
    return new Response(null, { status: result });
  }) as typeof fetch;
  return { impl, calls };
}

test("202 면 성공(null) — 비밀값을 실어 리다이렉트를 따라가지 않고 부른다", async () => {
  const { impl, calls } = fakeFetch(202);
  assert.equal(await callNextChunk(NEXT, "s3cret", "chain=3", impl), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, NEXT.toString());
  assert.equal(calls[0].init?.redirect, "manual");
  assert.deepEqual(calls[0].init?.headers, { authorization: "Bearer s3cret" });
});

test("202 가 아니면(로그인 페이지 200 · 리다이렉트 307 · 401) '다음 묶음 호출 실패' 문구", async () => {
  for (const status of [200, 307, 401, 500]) {
    const failure = await callNextChunk(NEXT, "s", "chain=3", fakeFetch(status).impl);
    assert.ok(failure);
    assert.match(failure, new RegExp(`HTTP ${status}`));
    assert.equal(classifySyncFailure(failure).kind, "chain");
  }
});

test("호출 자체가 실패해도 던지지 않고 문구 — 비밀값은 문구에 안 들어간다", async () => {
  const failure = await callNextChunk(NEXT, "s3cret", "chain=3", fakeFetch(new Error("fetch failed")).impl);
  assert.ok(failure);
  assert.match(failure, /chain=3/);
  assert.match(failure, /fetch failed/);
  assert.doesNotMatch(failure, /s3cret/);
  assert.equal(classifySyncFailure(failure).kind, "chain");
});
