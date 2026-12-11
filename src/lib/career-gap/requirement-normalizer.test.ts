import { test } from "node:test";
import assert from "node:assert/strict";
import { extractJobRequirements } from "./requirement-normalizer";
import { mockCareerRequirements } from "@/mocks/career-requirements.mock";
import type { Job } from "@/types";

/* 12-11 Opus QA 가 운영 공고에서 찾은 틀린 경우들을 그대로 옮겼다(글은 줄임) */
const job = (over: Partial<Job>): Job => ({ id: "j", title: "", companyName: "", jobCategory: "", description: "", ...over }) as Job;
const levels = (j: Job) =>
  Object.fromEntries(
    extractJobRequirements(j, mockCareerRequirements).map((e) => [mockCareerRequirements.find((r) => r.id === e.requirementId)!.key, e.requirementLevel]),
  );

test("요양 직종 코드여도 글에 요양보호사가 없으면 '필수'로 붙이지 않는다(생활지원사 공고)", () => {
  const got = levels(job({ occupationCode: "550102", title: "노인맞춤돌봄서비스 생활지원사 모집", description: "자격: 사회복지사 2급 우대, 자동차면허 2종 이상 필수" }));
  assert.equal(got.care_worker_certificate, undefined);
  assert.equal(got.social_worker_level_2, "PREFERRED");
  assert.equal(got.driving_available, "REQUIRED");
});

test("요양 직종 코드에 글에도 요양보호사가 있으면 '필수'(직종이 곧 법정 자격)", () => {
  assert.equal(levels(job({ occupationCode: "550102", title: "재가 요양보호사 모집" })).care_worker_certificate, "REQUIRED");
});

test("사회복지 직종 코드라도 글에 '우대'로만 적혀 있으면 우대", () => {
  const got = levels(job({ occupationCode: "231100", title: "복지관 직원", description: "사회복지사 2급 이상 소지자 우대" }));
  assert.equal(got.social_worker_level_2, "PREFERRED");
});

test("공고 글의 여러 운전 표현을 잡는다", () => {
  assert.equal(levels(job({ description: "필수 : 운전면허 자격증 보유하신분" })).driving_available, "REQUIRED");
  assert.equal(levels(job({ description: "운전면허(실제 운전가능 자) 우대" })).driving_available, "PREFERRED");
  assert.equal(levels(job({ description: "사무 보조, 엑셀 활용가능자 우대" })).computer_document, "PREFERRED");
});

test("처음 나온 곳이 아니라 '필수'가 붙은 곳을 본다", () => {
  const text = "본 기관은 사회복지사가 상주하는 곳입니다. 많은 지원 바랍니다. 그리고 여기는 다른 이야기입니다.\n지원 자격 필수: 사회복지사 2급";
  assert.equal(levels(job({ description: text })).social_worker_level_2, "REQUIRED");
});

test("그냥 언급만 되면 MENTIONED(카드에는 안 보임)", () => {
  assert.equal(levels(job({ description: "어르신 병원 동행 시 차량 운전이 있을 수 있습니다." })).driving_available, "MENTIONED");
});

test("「사회복지사업법」 결격사유 문장으로 사회복지사를 잡지 않는다", () => {
  const got = levels(job({ occupationCode: "531001", title: "조리원 채용", description: "(공통)필수 사회복지사업법에 따라 결격사유가 없는 자" }));
  assert.equal(got.social_worker_level_2, undefined);
});

test("말 자체가 등급을 말하는 '운전 우대'는 우대", () => {
  assert.equal(levels(job({ description: "운전 우대" })).driving_available, "PREFERRED");
});

test("나열식 문장: 머리글 '필수:'은 쉼표 뒤 항목에도, 끝의 '우대'는 앞 항목에도 걸린다", () => {
  assert.equal(levels(job({ description: "필수: 요양보호사, 운전면허 소지" })).driving_available, "REQUIRED");
  const pref = levels(job({ description: "우대사항: 운전가능자, 사회복지사 2급, 엑셀 가능" }));
  assert.equal(pref.social_worker_level_2, "PREFERRED");
  assert.equal(pref.computer_document, "PREFERRED");
  assert.equal(levels(job({ description: "사회복지사 2급, 요양보호사 우대" })).social_worker_level_2, "PREFERRED");
});

test("부정('필수 아님')은 등급으로 보지 않고, 외국인 '한글 가능'은 문서 작성이 아니다", () => {
  assert.equal(levels(job({ description: "운전면허 필수 아님" })).driving_available, "MENTIONED");
  assert.equal(levels(job({ description: "외국인 근로자 (한글 가능자 우대)" })).computer_document, undefined);
});

test("다음 줄 · 뒤 항목 머리글의 표시는 앞 자격에 붙지 않는다(운영 공고 예)", () => {
  assert.equal(levels(job({ description: "필수자격 : 사회복지사\n우대사항 : 경력자, 운전면허 소지자" })).social_worker_level_2, "REQUIRED");
  assert.equal(levels(job({ description: "* 사회복지사 2급이상 자격\n* 우대 : 운전면허 소지자" })).social_worker_level_2, "MENTIONED");
  assert.equal(levels(job({ description: "우대사항: 사회복지사 2급\n필수사항: 운전면허" })).social_worker_level_2, "PREFERRED");
  assert.equal(levels(job({ description: "필수사항: 요양보호사, 우대사항: 운전면허" })).care_worker_certificate, "REQUIRED");
  assert.equal(levels(job({ description: "필수조건: 요양보호사 / 우대조건: 운전면허" })).care_worker_certificate, "REQUIRED");
});

test("거리가 같으면 뒤 표시, 머리글은 문장을 넘지 않는다", () => {
  assert.equal(levels(job({ description: "요양보호사 필수 운전면허 우대" })).driving_available, "PREFERRED");
  assert.equal(levels(job({ description: "필수: 이력서 제출. 근무시간 09~18시. 주5일 근무. 요양보호사 자격증 소지자" })).care_worker_certificate, "MENTIONED");
});
