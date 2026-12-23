import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchWithRetry } from "./fetch-with-retry";

const URL_ = "https://example.test/list";

/** 차례대로 결과를 돌려주는 가짜 fetch. 숫자는 HTTP 상태, Error 는 연결 실패. */
function scriptedFetch(results: (number | Error)[]) {
  let calls = 0;
  const impl = (async () => {
    const r = results[Math.min(calls, results.length - 1)];
    calls += 1;
    if (r instanceof Error) throw r;
    return new Response("ok", { status: r });
  }) as typeof fetch;
  return { impl, count: () => calls };
}

const noSleep = async () => {};

test("처음에 성공하면 한 번만 부른다", async () => {
  const f = scriptedFetch([200]);
  const res = await fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: noSleep });
  assert.equal(res.status, 200);
  assert.equal(f.count(), 1);
});

test("연결이 끊기면(fetch failed) 다시 시도해 성공한다", async () => {
  const f = scriptedFetch([new TypeError("fetch failed"), 200]);
  const res = await fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: noSleep });
  assert.equal(res.status, 200);
  assert.equal(f.count(), 2);
});

test("서버 오류(5xx)와 429 는 다시 시도한다", async () => {
  const f = scriptedFetch([503, 429, 200]);
  const res = await fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: noSleep });
  assert.equal(res.status, 200);
  assert.equal(f.count(), 3);
});

test("세 번 모두 연결이 끊기면 마지막 오류를 던진다", async () => {
  const f = scriptedFetch([new TypeError("fetch failed")]);
  await assert.rejects(
    fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: noSleep }),
    /fetch failed/,
  );
  assert.equal(f.count(), 3);
});

test("세 번 모두 5xx 면 마지막 응답을 그대로 돌려준다(호출부가 HTTP 상태로 실패 처리)", async () => {
  const f = scriptedFetch([500]);
  const res = await fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: noSleep });
  assert.equal(res.status, 500);
  assert.equal(f.count(), 3);
});

test("4xx(429 제외)는 다시 시도하지 않는다 — 키·요청 문제라 재시도해도 같다", async () => {
  const f = scriptedFetch([401, 200]);
  const res = await fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: noSleep });
  assert.equal(res.status, 401);
  assert.equal(f.count(), 1);
});

test("다시 시도 전에 점점 길게 쉰다", async () => {
  const waits: number[] = [];
  const f = scriptedFetch([new TypeError("fetch failed")]);
  await assert.rejects(
    fetchWithRetry(URL_, {}, { fetchImpl: f.impl, sleep: async (ms) => void waits.push(ms) }),
  );
  assert.deepEqual(waits, [2000, 5000]);
});

test("시도마다 시간 제한 신호를 붙인다", async () => {
  let signal: AbortSignal | null | undefined;
  const impl = (async (_u: URL | string, init?: RequestInit) => {
    signal = init?.signal;
    return new Response("ok", { status: 200 });
  }) as typeof fetch;
  await fetchWithRetry(URL_, { cache: "no-store" }, { fetchImpl: impl, sleep: noSleep });
  assert.ok(signal instanceof AbortSignal);
});

test("헤더를 받은 뒤 본문을 받다 끊겨도 다시 시도한다", async () => {
  let calls = 0;
  const impl = (async () => {
    calls += 1;
    if (calls === 1) {
      const body = new ReadableStream({
        start(controller) {
          controller.error(new TypeError("terminated"));
        },
      });
      return new Response(body, { status: 200 });
    }
    return new Response("<ok/>", { status: 200 });
  }) as typeof fetch;
  const res = await fetchWithRetry(URL_, {}, { fetchImpl: impl, sleep: noSleep });
  assert.equal(await res.text(), "<ok/>");
  assert.equal(calls, 2);
});

test("호출부가 넘긴 취소 신호도 살리고, 스스로 취소했으면 다시 시도하지 않는다", async () => {
  const controller = new AbortController();
  let calls = 0;
  const impl = (async (_u: URL | string, init?: RequestInit) => {
    calls += 1;
    controller.abort();
    assert.equal(init?.signal?.aborted, true);
    throw new DOMException("aborted", "AbortError");
  }) as typeof fetch;
  await assert.rejects(fetchWithRetry(URL_, { signal: controller.signal }, { fetchImpl: impl, sleep: noSleep }));
  assert.equal(calls, 1);
});
