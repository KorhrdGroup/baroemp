import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminPointUseErrorMessage,
  allowedAmounts,
  consentRows,
  defaultAmount,
  isAllowedAmount,
  isPointUseTopic,
  isUsePlaceId,
  kstDotDate,
  MUST_TALK,
  pointsToNextUnit,
  pointUseErrorFromDb,
  pointUseErrorMessage,
  pointUseLedgerLabel,
  pointUseStatusNote,
  POINT_USE_ERROR_MESSAGES,
  stripPointUsePrefix,
  usableAmount,
  USE_PLACES,
} from "./use-places";

test("쓰는 곳 · 허용 금액: 시안 값(자격증 1·2만, 학점은행제 1·3·5·7·10만)", () => {
  assert.deepEqual(allowedAmounts("cert"), [10_000, 20_000]);
  assert.deepEqual(allowedAmounts("credit"), [10_000, 30_000, 50_000, 70_000, 100_000]);
  assert.equal(isAllowedAmount("cert", 20_000), true);
  assert.equal(isAllowedAmount("cert", 30_000), false);
  assert.equal(isAllowedAmount("credit", 70_000), true);
  assert.equal(isAllowedAmount("credit", 20_000), false);
  assert.equal(isAllowedAmount("credit", 10_000.5), false);
  assert.equal(isAllowedAmount("credit", "10000"), false);
  assert.equal(isUsePlaceId("cert"), true);
  assert.equal(isUsePlaceId("toString"), false);
  assert.deepEqual(
    USE_PLACES.map((p) => [p.id, p.org]),
    [
      ["cert", "한평생직업훈련"],
      ["credit", "한평생원격교육원"],
    ],
  );
});

test("쓸 수 있는 금액: 1만P 단위로 내림, 모자라면 더 모을 양", () => {
  assert.equal(usableAmount(0), 0);
  assert.equal(usableAmount(9_999), 0);
  assert.equal(usableAmount(10_000), 10_000);
  assert.equal(usableAmount(48_500), 40_000);
  assert.equal(usableAmount(-5), 0);
  assert.equal(usableAmount(Number.NaN), 0);
  assert.equal(pointsToNextUnit(3_200), 6_800);
  assert.equal(pointsToNextUnit(0), 10_000);
  assert.equal(pointsToNextUnit(12_000), 0);
});

test("처음 골라 둘 금액: 가진 포인트로 되는 가장 작은 것", () => {
  assert.equal(defaultAmount("credit", 45_000), 10_000);
  assert.equal(defaultAmount("cert", 5_000), 10_000);
});

test("문구: 상담이 꼭 필요한 이유는 붙임 띄어쓰기로 묶는다 · 동의 받는 곳은 기관 이름", () => {
  assert.ok(MUST_TALK.cert.short.includes("상담이 꼭 필요해요"));
  assert.ok(MUST_TALK.credit.full.startsWith("학점은행제는"));
  assert.deepEqual(consentRows("credit")[0], ["받는 곳", "한평생원격교육원"]);
  assert.deepEqual(consentRows("cert")[0], ["받는 곳", "한평생직업훈련"]);
  assert.equal(pointUseStatusNote("requested"), "담당자가 연락 드려요");
});

test("상담 신청 머리: [바로취업_포인트]", () => {
  const topic = "[바로취업_포인트] 학점은행제 수강료 · 30,000P 사용 신청 (한평생원격교육원)";
  assert.equal(isPointUseTopic(topic), true);
  assert.equal(isPointUseTopic("취업 상담 원해요"), false);
  assert.equal(isPointUseTopic(undefined), false);
  assert.equal(stripPointUsePrefix(topic), "학점은행제 수강료 · 30,000P 사용 신청 (한평생원격교육원)");
  assert.equal(stripPointUsePrefix("그냥 글"), "그냥 글");
});

test("내역 줄 이름: 신청 · 사용 완료 · 취소 되돌림", () => {
  assert.equal(pointUseLedgerLabel("use_request", "credit", "requested"), "학점은행제 수강료 사용 신청(상담 후 차감)");
  assert.equal(pointUseLedgerLabel("use_request", "cert", "used"), "자격증 발급비 사용 완료");
  assert.equal(pointUseLedgerLabel("use_request", "credit", "cancelled"), "학점은행제 수강료 사용 신청(취소됨)");
  assert.equal(pointUseLedgerLabel("use_request", "cert", "cancelled"), "자격증 발급비 사용 신청(취소됨)");
  assert.equal(pointUseLedgerLabel("use_cancel", "credit", "cancelled"), "학점은행제 수강료 사용 취소 · 되돌림");
  assert.equal(pointUseLedgerLabel("use_cancel", undefined, undefined), "사용 취소 · 되돌림");
  assert.equal(pointUseLedgerLabel("attendance", "cert", "used"), null);
});

test("오류 코드 → 문구: DB 메시지에서 코드를 찾고, 모르면 unknown", () => {
  assert.equal(pointUseErrorFromDb("point_use_insufficient"), "insufficient");
  assert.equal(pointUseErrorFromDb("ERROR: point_use_not_verified"), "not_verified");
  assert.equal(pointUseErrorFromDb("point_use_already_requested"), "already_requested");
  assert.equal(pointUseErrorFromDb("point_use_invalid_amount"), "invalid_amount");
  assert.equal(
    pointUseErrorFromDb('duplicate key value violates unique constraint "uq_point_use_requests_open"', "23505"),
    "already_requested",
  );
  assert.equal(pointUseErrorFromDb("point_use_something_new"), "unknown");
  assert.equal(pointUseErrorFromDb("connection reset"), "unknown");
  assert.equal(pointUseErrorFromDb(null), "unknown");
  for (const [code, text] of Object.entries(POINT_USE_ERROR_MESSAGES)) {
    assert.ok(/[가-힣]/.test(text), `${code} 문구는 한국어`);
  }
  assert.equal(pointUseErrorMessage("insufficient"), POINT_USE_ERROR_MESSAGES.insufficient);
});

test("관리자 처리 오류 문구", () => {
  assert.equal(adminPointUseErrorMessage("already_decided", "used"), "이미 처리된 신청입니다 (사용 처리). 화면을 새로고침해 주세요.");
  assert.equal(adminPointUseErrorMessage("already_decided", "toString"), "이미 처리된 신청입니다. 화면을 새로고침해 주세요.");
  assert.equal(adminPointUseErrorMessage("not_admin"), "관리자 계정만 처리할 수 있습니다.");
  assert.equal(adminPointUseErrorMessage(undefined), "처리하지 못했습니다. 잠시 뒤 다시 시도해주세요.");
});

test("한국 날짜: 자정 넘어가는 시각", () => {
  assert.equal(kstDotDate("2026-12-08T15:30:00Z"), "2026.12.09");
  assert.equal(kstDotDate("2026-12-08T14:59:00Z"), "2026.12.08");
  assert.equal(kstDotDate("bad"), "");
});
