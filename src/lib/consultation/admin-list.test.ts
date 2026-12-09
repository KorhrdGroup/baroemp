import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONSULTATION_FILTERS,
  consultationListHref,
  pageRange,
  parseConsultationFilter,
  parsePage,
  pointUseAdminHref,
  pointUseRequestIdFromTopic,
  resolveListPage,
  totalPages,
} from "./admin-list";

test("탭: 기본은 새 신청(처리 전), 모르는 값도 새 신청", () => {
  assert.equal(parseConsultationFilter(undefined), "new");
  assert.equal(parseConsultationFilter("oops"), "new");
  assert.equal(parseConsultationFilter(["done"]), "new");
  assert.equal(parseConsultationFilter("done"), "done");
  assert.equal(parseConsultationFilter("all"), "all");
  assert.equal(CONSULTATION_FILTERS[0], "new");
  assert.equal(CONSULTATION_FILTERS.at(-1), "all");
});

test("쪽 번호 · range", () => {
  assert.equal(parsePage(undefined), 1);
  assert.equal(parsePage("0"), 1);
  assert.equal(parsePage("-3"), 1);
  assert.equal(parsePage("abc"), 1);
  assert.equal(parsePage("3"), 3);
  assert.deepEqual(pageRange(1, 50), { from: 0, to: 49 });
  assert.deepEqual(pageRange(3, 50), { from: 100, to: 149 });
  assert.equal(totalPages(0, 50), 1);
  assert.equal(totalPages(50, 50), 1);
  assert.equal(totalPages(51, 50), 2);
});

test("목록 주소: 기본값은 뺀다", () => {
  assert.equal(consultationListHref("new"), "/admin/consultations");
  assert.equal(consultationListHref("new", 2), "/admin/consultations?page=2");
  assert.equal(consultationListHref("all", 3), "/admin/consultations?status=all&page=3");
  assert.equal(consultationListHref("done"), "/admin/consultations?status=done");
});

test("포인트 사용 신청 줄에서 신청 번호를 꺼낸다(DB 0115 문구)", () => {
  const id = "0b7c6c55-1d2e-4f3a-9b8c-7d6e5f4a3b2c";
  const topic =
    `[바로취업_포인트] 학점은행제 수강료 · 30,000P 사용 신청 (한평생원격교육원)\n상담 뒤 관리자 > 포인트 관리 > 사용 신청에서 "사용 처리" 또는 "취소"를 눌러 주세요. 신청 번호 ${id}`;
  assert.equal(pointUseRequestIdFromTopic(topic), id);
  // 일반 상담 글에 같은 문구가 있어도 포인트 줄이 아니면 무시
  assert.equal(pointUseRequestIdFromTopic(`궁금한 것: 신청 번호 ${id}`), null);
  assert.equal(pointUseRequestIdFromTopic("[바로취업_포인트] 번호 없음"), null);
  assert.equal(pointUseRequestIdFromTopic(null), null);
});

test("포인트 관리 주소", () => {
  assert.equal(pointUseAdminHref("abc"), "/admin/points?req=abc#point-use-requests");
  assert.equal(pointUseAdminHref(null), "/admin/points#point-use-requests");
});

test("마지막 쪽 뒤(PGRST103 · 416)는 오류 대신 빈 쪽 + 따로 센 전체 수", () => {
  const outOfRange = { data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" }, count: null };
  assert.deepEqual(resolveListPage(outOfRange, 57), { rows: [], total: 57 });
  // 다른 오류는 null → 부르는 쪽이 던진다(빈 목록을 "신청 없음"으로 잘못 보이지 않게)
  assert.equal(resolveListPage({ data: null, error: { code: "42501", message: "denied" }, count: null }, 57), null);
  assert.deepEqual(resolveListPage({ data: [{ id: "a" }], error: null, count: 12 }, 99), { rows: [{ id: "a" }], total: 12 });
  assert.deepEqual(resolveListPage({ data: [{ id: "a" }], error: null, count: null }, 99), { rows: [{ id: "a" }], total: 1 });
});
