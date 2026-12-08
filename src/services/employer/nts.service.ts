// src/services/employer/nts.service.ts
import "server-only";
import { parseNtsStatusResponse, type NtsStatusResult } from "@/lib/employer/nts-status";

const ENDPOINT = "https://api.odcloud.kr/api/nts-businessman/v1/status";

export class NtsUnavailableError extends Error {}

function serviceKey(): string | null {
  const key = process.env.NTS_SERVICE_KEY?.trim() || process.env.PUBLIC_SERVICE_API_KEY?.trim();
  return key || null;
}

/**
 * 국세청 사업자 상태조회(공공데이터포털 15081808). POST JSON { b_no: [번호] }.
 * 키가 이미 인코딩돼(%) 있으면 그대로, 아니면 인코딩해서 붙인다.
 * 실패(키 없음 · 네트워크 · 2xx 아님 · 응답 형식 다름)는 모두 NtsUnavailableError — 통과시키지 않는다.
 */
export async function fetchNtsStatus(bno: string, fetchImpl: typeof fetch = fetch): Promise<NtsStatusResult> {
  const key = serviceKey();
  if (!key) throw new NtsUnavailableError("국세청 조회 키가 없습니다.");
  const encoded = key.includes("%") ? key : encodeURIComponent(key);
  let res: Response;
  try {
    res = await fetchImpl(`${ENDPOINT}?serviceKey=${encoded}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ b_no: [bno] }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    throw new NtsUnavailableError(`국세청 조회 실패: ${(e as Error).message}`);
  }
  if (!res.ok) throw new NtsUnavailableError(`국세청 조회 실패: HTTP ${res.status}`);
  const parsed = parseNtsStatusResponse(await res.json().catch(() => null), bno);
  if (!parsed) throw new NtsUnavailableError("국세청 응답 형식이 다릅니다.");
  return parsed;
}
