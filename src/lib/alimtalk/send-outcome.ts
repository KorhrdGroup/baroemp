/*
  알리고(중계기) 발송 결과를 "보냄 · 확실한 실패 · 접수 여부 모름(uncertain)"으로 나눈다(12/9 점검 리뷰).
  server-only 가 없어 단위 테스트한다(send-outcome.test.ts). 발송은 lib/alimtalk/index.ts 가 한다.

  - 모름(uncertain) → 공고 알림 기록이 unknown 으로 남고 같은 공고를 다시 보내지 않는다.
  - 확실한 실패 → failed. 다음 실행에서 다시 보낼 수 있다.
  나누는 기준:
   - 응답 없음(시간 초과) · 중간에 끊김: 요청이 알리고까지 갔을 수 있다 → 모름
   - 연결 거절 · 주소 못 찾음(ECONNREFUSED · ENOTFOUND · EAI_AGAIN): 요청이 나가지도 못했다 → 확실한 실패
   - 중계기가 알리고로 넘기다 실패(code -502) · HTTP 5xx: 알리고까지 갔는지 모른다 → 모름
   - 응답 본문을 못 읽음(중계기 오류 화면 등) → 모름
   - 알리고가 code ≠ 0 으로 답함(키 · 템플릿 오류 등) → 확실한 실패
*/

export type AligoSendClass = { ok: true } | { ok: false; uncertain: boolean; error: string };

/** 요청이 상대에게 닿지도 못했음이 확실한 연결 오류 코드 */
const NOT_SENT_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

function errorCodes(error: unknown): string[] {
  const codes: string[] = [];
  const visit = (e: unknown, depth: number) => {
    if (!e || typeof e !== "object" || depth > 3) return;
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") codes.push(code);
    visit((e as { cause?: unknown }).cause, depth + 1);
    // 여러 주소를 차례로 시도하면(happy eyeballs) AggregateError 의 errors 에 하나씩 담긴다
    const errors = (e as { errors?: unknown }).errors;
    if (Array.isArray(errors)) for (const inner of errors) visit(inner, depth + 1);
  };
  visit(error, 0);
  return codes;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

/** fetch 자체가 던졌을 때. */
export function classifyAligoFetchError(error: unknown): AligoSendClass {
  if (isTimeout(error)) return { ok: false, uncertain: true, error: "알리고 응답 없음(시간 초과) · 접수 여부 모름" };
  const codes = errorCodes(error);
  if (codes.length > 0 && codes.every((c) => NOT_SENT_CODES.has(c))) {
    return { ok: false, uncertain: false, error: `알리고 연결 실패(${codes[0]}) · 보내지 않음` };
  }
  return { ok: false, uncertain: true, error: "알리고 연결 끊김 · 접수 여부 모름" };
}

/** 응답을 받았을 때. json 은 본문을 못 읽었으면 null. */
export function classifyAligoResponse(httpStatus: number, json: { code?: unknown; message?: unknown } | null): AligoSendClass {
  if (json?.code === 0 && httpStatus < 500) return { ok: true };
  const message = typeof json?.message === "string" && json.message ? json.message : undefined;
  if (!json) return { ok: false, uncertain: true, error: `알리고 응답을 읽지 못함(HTTP ${httpStatus}) · 접수 여부 모름` };
  if (json.code === -502 || httpStatus >= 500) {
    return { ok: false, uncertain: true, error: `중계기 · 알리고 오류(HTTP ${httpStatus}${message ? ` · ${message}` : ""}) · 접수 여부 모름` };
  }
  return { ok: false, uncertain: false, error: message ?? `code ${String(json.code)}` };
}
