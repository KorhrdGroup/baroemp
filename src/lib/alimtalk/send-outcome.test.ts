import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyAligoFetchError, classifyAligoResponse } from "./send-outcome";

/** Node fetch(undici)가 연결 단계에서 던지는 모양: TypeError("fetch failed") + cause.code */
function fetchFailed(cause: unknown): Error {
  const e = new TypeError("fetch failed");
  (e as { cause?: unknown }).cause = cause;
  return e;
}

test("시간 초과는 접수 여부 모름", () => {
  const timeout = new Error("timeout");
  timeout.name = "TimeoutError";
  const r = classifyAligoFetchError(timeout);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.uncertain, true);
});

test("연결 거절 · 주소 못 찾음은 확실한 실패(요청이 나가지 못했다)", () => {
  for (const code of ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]) {
    const r = classifyAligoFetchError(fetchFailed(Object.assign(new Error(code), { code })));
    assert.equal(!r.ok && r.uncertain, false, code);
    assert.match(!r.ok ? r.error : "", new RegExp(code));
  }
  // 여러 주소를 차례로 시도한 경우(AggregateError) — 모두 거절이면 확실한 실패
  const agg = Object.assign(new AggregateError([Object.assign(new Error("a"), { code: "ECONNREFUSED" }), Object.assign(new Error("b"), { code: "ECONNREFUSED" })]), {
    code: "ECONNREFUSED",
  });
  const r = classifyAligoFetchError(fetchFailed(agg));
  assert.equal(!r.ok && r.uncertain, false);
});

test("중간에 끊김(ECONNRESET 등) · 원인 모름은 접수 여부 모름", () => {
  const reset = classifyAligoFetchError(fetchFailed(Object.assign(new Error("reset"), { code: "ECONNRESET" })));
  assert.equal(!reset.ok && reset.uncertain, true);
  const unknown = classifyAligoFetchError(new Error("??"));
  assert.equal(!unknown.ok && unknown.uncertain, true);
});

test("응답: code 0 이면 보냄", () => {
  assert.deepEqual(classifyAligoResponse(200, { code: 0, message: "성공" }), { ok: true });
});

test("응답: 중계기 -502 · HTTP 5xx · 본문 못 읽음은 접수 여부 모름", () => {
  const relay = classifyAligoResponse(502, { code: -502, message: "aligo timeout" });
  assert.equal(!relay.ok && relay.uncertain, true);
  const relayOk = classifyAligoResponse(200, { code: -502 });
  assert.equal(!relayOk.ok && relayOk.uncertain, true);
  const server = classifyAligoResponse(503, { code: -99, message: "busy" });
  assert.equal(!server.ok && server.uncertain, true);
  const html = classifyAligoResponse(500, null);
  assert.equal(!html.ok && html.uncertain, true);
  const htmlOk = classifyAligoResponse(200, null);
  assert.equal(!htmlOk.ok && htmlOk.uncertain, true);
});

test("응답: 알리고가 거절(code ≠ 0, 4xx/2xx)하면 확실한 실패", () => {
  const r = classifyAligoResponse(200, { code: -101, message: "템플릿 불일치" });
  assert.deepEqual(r, { ok: false, uncertain: false, error: "템플릿 불일치" });
  const token = classifyAligoResponse(401, { code: -401, message: "relay token mismatch" });
  assert.equal(!token.ok && token.uncertain, false);
});
