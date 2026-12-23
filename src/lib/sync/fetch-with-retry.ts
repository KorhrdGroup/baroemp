/**
 * 공공 API(고용24 등)를 부를 때 일시적인 끊김에 한해 몇 번 다시 시도하고, 본문까지 다 받아 돌려준다.
 *
 * 2026-12-23 새벽 고용24 공고 수집이 두 번째 묶음에서 "fetch failed"(연결 끊김) 한 번에 멈춰,
 * 남은 묶음과 끝난 공고 끄기가 그날 통째로 빠졌다. 한 번의 끊김으로 하루 수집을 잃지 않게 한다.
 *
 * - 다시 시도하는 경우: 연결 실패·시간 초과·본문 받다 끊김(예외), HTTP 5xx, 429.
 * - 다시 시도하지 않는 경우: 그 밖의 4xx(키·요청 문제라 다시 해도 같다).
 * - 다 실패하면 예외는 마지막 예외를 던지고, 5xx·429 는 마지막 응답을 그대로 돌려준다
 *   (호출부가 지금처럼 HTTP 상태로 실패를 기록한다).
 * - 돌려주는 Response 는 본문을 이미 다 받아 둔 것이다 — 헤더 뒤에 끊기는 경우도 재시도 안에서 잡기 위해서다.
 */

/** 다시 시도 전 쉬는 시간. 길이 + 1 이 총 시도 횟수다. */
const RETRY_WAITS_MS = [2000, 5000];
/** 한 번 시도(본문까지)의 시간 제한. 고용24 목록 한 쪽은 보통 1초 안팎이라 넉넉하게 잡는다. */
const ATTEMPT_TIMEOUT_MS = 15_000;

export interface FetchWithRetryDeps {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 429;
}

/** "fetch failed" 의 진짜 원인(ECONNRESET 등)은 cause 에 있다 — 다음 장애 때 원인을 알 수 있게 같이 남긴다. URL(인증키)은 남기지 않는다. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as { code?: unknown; message?: unknown } | undefined;
  const causeText = cause ? String(cause.code ?? cause.message ?? "") : "";
  return causeText ? `${error.message} (${causeText})` : error.message;
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  { fetchImpl = fetch, sleep = defaultSleep }: FetchWithRetryDeps = {},
): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const isLast = attempt >= RETRY_WAITS_MS.length;
    const timeout = AbortSignal.timeout(ATTEMPT_TIMEOUT_MS);
    // 호출부가 취소 신호를 넘겼으면 그것도 살린다.
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      const response = await fetchImpl(url, { ...init, signal });
      if (!isRetryableStatus(response.status) || isLast) {
        const body = await response.text();
        return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
      }
      // 다시 시도할 응답의 본문은 읽지 않고 버린다(연결을 붙잡고 있지 않게).
      await response.body?.cancel().catch(() => {});
      console.warn(`[fetch-with-retry] HTTP ${response.status}, ${attempt + 1}번째 시도 실패 — 다시 시도`);
    } catch (error) {
      // 호출부가 스스로 취소했으면 다시 시도하지 않는다.
      if (isLast || init.signal?.aborted) throw error;
      console.warn(`[fetch-with-retry] ${describeError(error)}, ${attempt + 1}번째 시도 실패 — 다시 시도`);
    }
    await sleep(RETRY_WAITS_MS[attempt]);
  }
}
