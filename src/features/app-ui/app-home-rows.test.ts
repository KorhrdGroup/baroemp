import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicEmployer, jobTags, readWorkDays, readWorkHours, requiredLicense, workTimeText } from "./app-home-rows";

test("근무시간: 한글 오전 · 오후 꼴", () => {
  assert.equal(readWorkHours("(오전) 9시 00분 ~ (오후) 6시 00분"), "09:00~18:00");
  assert.equal(readWorkHours("(오전) 8시 30분 ~ (오후) 12시 30분"), "08:30~12:30");
  assert.equal(readWorkHours("(정오) 12시 ~ (오후) 4시"), "12:00~16:00");
});

test("근무시간: 숫자 꼴 · 밤샘", () => {
  assert.equal(readWorkHours("09:00 ~ 18:00"), "09:00~18:00");
  assert.equal(readWorkHours("22:00~07:00"), "22:00~다음 날 07:00");
});

test("근무시간: 못 읽으면 비운다", () => {
  assert.equal(readWorkHours(undefined), "");
  assert.equal(readWorkHours("협의"), "");
  assert.equal(readWorkHours("09:00 부터"), "");
});

test("근무 요일 · 시간 한 줄", () => {
  assert.equal(readWorkDays("주5일근무"), "주5일");
  assert.equal(readWorkDays(undefined), "");
  assert.equal(workTimeText("주5일", "09:00~18:00"), "주5일 · 09:00~18:00");
  assert.equal(workTimeText("", "09:00~18:00"), "09:00~18:00");
  assert.equal(workTimeText("", ""), "");
});

test("꼬리표: 경력 무관 · 근무 형태 · 공공 · 자격", () => {
  assert.deepEqual(jobTags({ beginner: true, workTypeLabel: "파트타임", companyName: "수원시청", jobCategory: "550102" }), [
    "경력 무관",
    "파트타임",
    "공공 일자리",
    "요양보호사 자격 필요",
  ]);
  assert.deepEqual(jobTags({ beginner: false, workTypeLabel: "-", companyName: "바로요양원", jobCategory: "031000" }), []);
});

test("공공 일자리는 학원을 빼고, 자격은 직종코드 앞자리로", () => {
  assert.equal(isPublicEmployer("구립도서관"), true);
  assert.equal(isPublicEmployer("국립학원"), false);
  assert.equal(requiredLicense("307500"), "간호조무사");
  // 간호사 · 보건교사(304x), 산후조리 도우미 등 기타 보건(3079)에는 붙이지 않는다
  assert.equal(requiredLicense("304001"), null);
  assert.equal(requiredLicense("307900"), null);
  assert.equal(requiredLicense("550100"), "요양보호사");
  assert.equal(requiredLicense("230100"), null);
});
