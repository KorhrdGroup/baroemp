/**
 * 국세청 사업자 상태조회(공공데이터포털 15081808) 응답 해석.
 * 응답: { status_code: "OK", data: [{ b_no, b_stt, b_stt_cd: "01"|"02"|"03"|"", tax_type, ... }] }
 * b_stt_cd 01 계속사업자 · 02 휴업 · 03 폐업, 비어 있으면 국세청에 없는 번호.
 */
export type NtsBusinessStatus = "active" | "suspended" | "closed" | "unregistered";

export interface NtsStatusResult {
  status: NtsBusinessStatus;
  code: string | null;
  taxType: string | null;
}

export function parseNtsStatusResponse(body: unknown, bno: string): NtsStatusResult | null {
  if (!body || typeof body !== "object") return null;
  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data)) return null;
  const row = data.find((r) => r && typeof r === "object" && (r as { b_no?: unknown }).b_no === bno) as
    | { b_stt_cd?: unknown; tax_type?: unknown }
    | undefined;
  if (!row) return null;
  const code = typeof row.b_stt_cd === "string" && row.b_stt_cd ? row.b_stt_cd : null;
  const taxType = typeof row.tax_type === "string" && row.tax_type ? row.tax_type : null;
  const status: NtsBusinessStatus =
    code === "01" ? "active" : code === "02" ? "suspended" : code === "03" ? "closed" : "unregistered";
  return { status, code, taxType };
}
