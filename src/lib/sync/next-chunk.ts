/*
  크론 체인(sync-jobs · sync-job-details)이 다음 묶음을 자기 자신에게 부를 때 쓴다.
  상대편은 받자마자 202 를 돌려주므로 202 만 성공이다. 리다이렉트를 따라가면 Vercel 로그인 페이지의 200 을
  성공으로 오인하므로 따라가지 않고 상태를 본다. 다음 묶음이 안 불리면 사이클이 거기서 끊기는데 실행 기록엔
  실패가 안 남는다 — 실패 문구를 돌려줘 부르는 쪽이 운영자 문자(alertSyncFailure)를 보낸다.
  문구는 "다음 묶음 …" 으로 시작해 실패 이유 분류(lib/sync/sync-failure.ts)에서 "다음 묶음 호출 실패"로 잡힌다.
*/

/** 다음 묶음 호출. 성공(202)이면 null, 아니면 실패 문구. 절대 throw 하지 않는다. */
export async function callNextChunk(
  next: URL,
  secret: string,
  label: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const res = await fetchImpl(next, { headers: { authorization: `Bearer ${secret}` }, redirect: "manual" });
    if (res.status === 202) return null;
    return `다음 묶음(${next.origin}, ${label}) 호출 실패: HTTP ${res.status}`;
  } catch (error) {
    return `다음 묶음(${label}) 호출 실패: ${error instanceof Error ? error.message : String(error)}`;
  }
}
