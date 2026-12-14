import { test } from "node:test";
import assert from "node:assert/strict";
import { relatedCerts } from "./related-certs";

const names = (title: string, group?: string) => relatedCerts(title, group).map((c) => c.name);

test("관련 자격증: 제목에 든 말이 먼저, 모자라면 직종으로 채워 많아야 3개", () => {
  assert.deepEqual(names("재가 요양보호사 모집", "care_worker"), ["노인돌봄생활지원사", "실버인지활동지도사", "실버케어지도사"]);
  assert.equal(names("병원동행 매니저 구합니다", "care_worker")[0], "병원동행매니저");
  assert.equal(names("병원동행 매니저 구합니다", "care_worker").length, 3);
  assert.deepEqual(names("카페 바리스타", "cook"), ["바리스타"]);
});

test("관련 자격증: 맞는 과정이 없으면 빈 목록(병원 이름만으로 걸리지 않는다)", () => {
  assert.deepEqual(names("한빛병원 조리원", "cook"), []);
  assert.deepEqual(names("1톤 배송 기사", "logistics_driver"), []);
  assert.deepEqual(names("경비원", undefined), []);
});

test("관련 자격증: 과정 주소는 이름을 통째로 감싼다", () => {
  assert.equal(relatedCerts("간병인", undefined)[0].href, `https://www.korhrd.co.kr/courses/${encodeURIComponent("간병사 1급")}`);
});
