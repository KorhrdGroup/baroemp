import { test } from "node:test";
import assert from "node:assert/strict";
import { appJobCoords, appJobDeadlineText, appJobHoursText, appJobFinishWhere, appJobGoSourceText, appJobSourceLabel, blankDash } from "./job-detail-view";

test("appJobSourceLabel: 출처 이름", () => {
  assert.equal(appJobSourceLabel("work24"), "고용24");
  assert.equal(appJobSourceLabel("ssis_welfare"), "한국사회보장정보원(사회복지시설)");
  assert.equal(appJobSourceLabel("employer_board"), "사장님 직접");
  assert.equal(appJobSourceLabel("partner_x"), "외부");
  assert.equal(appJobSourceLabel(undefined), "");
});

test("appJobGoSourceText · appJobFinishWhere: 전화 공고는 전화로, 고용24는 고용24에서", () => {
  assert.equal(appJobGoSourceText("ssis_welfare", "tel:0212345678"), "전화로 지원하기");
  assert.equal(appJobFinishWhere("ssis_welfare", "tel:0212345678"), "전화로");
  assert.equal(appJobGoSourceText("work24", "https://www.work24.go.kr/x"), "고용24에서 지원하기");
  assert.equal(appJobFinishWhere("work24", "https://www.work24.go.kr/x"), "고용24에서");
  assert.equal(appJobGoSourceText("ssis_welfare", "https://x.example"), "원본 공고에서 지원하기");
  assert.equal(appJobFinishWhere(undefined, undefined), "원본 공고에서");
});

test("appJobDeadlineText: 마감일이 있으면 날짜와 남은 날, 없으면 상시 채용", () => {
  assert.equal(appJobDeadlineText("2026-12-20T00:00:00+09:00", "D-4"), "2026-12-20 (D-4)");
  assert.equal(appJobDeadlineText(undefined, "상시채용"), "상시 채용");
  assert.equal(appJobDeadlineText(null, "상시채용"), "상시 채용");
});

test("blankDash: 값 없음 · '-' 는 빈칸", () => {
  assert.equal(blankDash("-"), "");
  assert.equal(blankDash(" - "), "");
  assert.equal(blankDash(undefined), "");
  assert.equal(blankDash("신입"), "신입");
});

test("appJobHoursText: 한 구간은 다듬고, 여러 구간 · 못 읽는 글은 원문", () => {
  assert.equal(appJobHoursText("09:00 ~ 18:00"), "09:00~18:00");
  assert.equal(appJobHoursText("(오전) 9시 00분 ~ (오후) 6시 00분"), "09:00~18:00");
  assert.equal(appJobHoursText("평일 09:00~18:00, 토 09:00~13:00"), "평일 09:00~18:00, 토 09:00~13:00");
  assert.equal(appJobHoursText("협의"), "협의");
  assert.equal(appJobHoursText(undefined), "");
});

test("appJobCoords: 우리나라 둘레 안의 숫자일 때만 지도", () => {
  assert.deepEqual(appJobCoords(37.2636, 127.0286), { lat: 37.2636, lng: 127.0286 });
  assert.equal(appJobCoords(undefined, 127), undefined);
  assert.equal(appJobCoords(0, 0), undefined);
  assert.equal(appJobCoords(127.0286, 37.2636), undefined); // 뒤바뀐 값
  assert.equal(appJobCoords(Number.NaN, 127), undefined);
});
