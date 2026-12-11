import { test } from "node:test";
import assert from "node:assert/strict";
import { joinBrokenLines, splitNumbers, supportApplyMethod, supportContactLines, supportDocumentGroups } from "./support-format";

test("필요서류: 쉼표 · 빗금 덩어리를 서류별로 끊고 '~의 경우'로 묶는다(괄호 안은 그대로)", () => {
  const raw = "조기재취업수당 청구서, 근로자의 경우 1년 이상 재직사실이 확인되는 근로계약서 또는 재직증명서, 월 임금내역 등 / 자영업의 경우 12개월 이상 사업 영위 자료(사업자등록증, 과세증명자료, 매출전표 등)";
  assert.deepEqual(supportDocumentGroups([raw]), [
    { items: ["조기재취업수당 청구서"] },
    { label: "근로자의 경우", items: ["1년 이상 재직사실이 확인되는 근로계약서 또는 재직증명서", "월 임금내역 등"] },
    { label: "자영업의 경우", items: ["12개월 이상 사업 영위 자료(사업자등록증, 과세증명자료, 매출전표 등)"] },
  ]);
});

test("필요서류: 이미 나뉜 목록 · 숫자 쉼표는 그대로", () => {
  assert.deepEqual(supportDocumentGroups(["신분증", "소득증빙서류"]), [{ items: ["신분증", "소득증빙서류"] }]);
  assert.deepEqual(supportDocumentGroups(["통장 사본(1,000원 이상 잔액)"]), [{ items: ["통장 사본(1,000원 이상 잔액)"] }]);
  assert.deepEqual(supportDocumentGroups([]), []);
});

test("신청방법: 방식 말은 칩, 나머지는 원문 줄", () => {
  assert.deepEqual(supportApplyMethod("기타 온라인신청 · 방문신청 / 접수기관: 고용노동부 각 지역 관할 고용센터"), {
    methods: ["온라인 신청", "방문 신청"],
    notes: ["접수기관: 고용노동부 각 지역 관할 고용센터"],
  });
  assert.deepEqual(supportApplyMethod("고용센터 방문 또는 워크넷 온라인 신청"), { methods: [], notes: ["고용센터 방문 또는 워크넷 온라인 신청"] });
  assert.deepEqual(supportApplyMethod("HRD-Net 온라인 신청"), { methods: [], notes: ["HRD-Net 온라인 신청"] });
  assert.deepEqual(supportApplyMethod("주민센터에 문의"), { methods: [], notes: ["주민센터에 문의"] });
  assert.equal(supportApplyMethod(undefined), null);
});

test("문의처: 전화번호를 걸 수 있게 떼고, 금액 같은 숫자는 번호로 보지 않는다", () => {
  assert.deepEqual(supportContactLines("고용노동부 고객상담센터/1350"), [
    { name: "고용노동부 고객상담센터", phone: { display: "1350", dial: "1350" } },
  ]);
  assert.deepEqual(supportContactLines("보건복지상담센터 129 || 서울시 일자리정책과 02-2133-5432"), [
    { name: "보건복지상담센터", phone: { display: "129", dial: "129" } },
    { name: "서울시 일자리정책과", phone: { display: "02-2133-5432", dial: "0221335432" } },
  ]);
  assert.deepEqual(supportContactLines("국번없이 1350"), [{ name: "국번없이 1350", phone: { display: "1350", dial: "1350" } }]);
  assert.deepEqual(supportContactLines("관할 주민센터"), [{ name: "관할 주민센터" }]);
});

test("사업 상세: 쉼표로 끝난 줄만 다음 줄과 잇는다", () => {
  assert.equal(joinBrokenLines("유형인지\n파악하고,\n희망하는 업종"), "유형인지\n파악하고, 희망하는 업종");
  assert.equal(joinBrokenLines("가능한지,\n- 세부 항목"), "가능한지,\n- 세부 항목");
});

test("숫자 강조: 홀수 칸이 숫자 조각", () => {
  const parts = splitNumbers("최소 4~7회차의 상담, 잔여 일수의 1/2를 지급, 최대 500만원");
  assert.deepEqual(parts.filter((_, i) => i % 2 === 1), ["4~7회차", "1/2", "최대 500만원"]);
  assert.equal(parts.join(""), "최소 4~7회차의 상담, 잔여 일수의 1/2를 지급, 최대 500만원");
});
