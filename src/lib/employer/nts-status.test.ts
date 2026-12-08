import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNtsStatusResponse } from "./nts-status";

const row = (over: Record<string, string>) => ({
  status_code: "OK",
  request_cnt: 1,
  data: [{ b_no: "2208162517", b_stt: "", b_stt_cd: "", tax_type: "", tax_type_cd: "", end_dt: "", ...over }],
});

test("01 은 계속사업자", () => {
  const r = parseNtsStatusResponse(row({ b_stt: "계속사업자", b_stt_cd: "01", tax_type: "부가가치세 일반과세자" }), "2208162517");
  assert.deepEqual(r, { status: "active", code: "01", taxType: "부가가치세 일반과세자" });
});

test("02 휴업, 03 폐업", () => {
  assert.equal(parseNtsStatusResponse(row({ b_stt_cd: "02" }), "2208162517")?.status, "suspended");
  assert.equal(parseNtsStatusResponse(row({ b_stt_cd: "03" }), "2208162517")?.status, "closed");
});

test("코드가 비어 있으면 국세청에 없는 번호", () => {
  const r = parseNtsStatusResponse(row({ tax_type: "국세청에 등록되지 않은 사업자등록번호입니다." }), "2208162517");
  assert.equal(r?.status, "unregistered");
});

test("형식이 다르거나 번호가 다르면 null", () => {
  assert.equal(parseNtsStatusResponse({ foo: 1 }, "2208162517"), null);
  assert.equal(parseNtsStatusResponse(row({ b_stt_cd: "01" }), "1111111111"), null);
});
