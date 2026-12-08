import { test } from "node:test";
import assert from "node:assert/strict";
import { addressToArea, buildResumeSnapshot } from "./resume-snapshot";
import { directApplyConsentText } from "./constants";
import type { Resume } from "@/types";
import type { ResumeItemSectionType } from "@/types/resume";

const resume = {
  id: "r1", userId: "u1", sectionCodes: [], title: "기본 이력서", status: "completed", isPrimary: true, version: 3,
  completeness: 90, name: "홍길동", email: "a@b.c", phone: "010-1234-5678", birthDate: "1965-03-01",
  address: "충남 서천군 서천읍 군청로 57", gender: "male", addressDetail: "101호", summary: "성실합니다", desiredJobTitle: "요양보호사",
  photoUrl: "https://x/y.jpg", createdAt: "2026-01-01", updatedAt: "2026-02-01",
} as unknown as Resume;

test("사본에는 이력서 본문과 하위 항목이 들어가고 상세주소 · 사진 · 성별은 빠진다", () => {
  const s = buildResumeSnapshot(
    resume,
    {
      educations: [{ id: "e", resumeId: "r1", schoolName: "서천고", orderIndex: 0 }],
      experiences: [{ id: "x", resumeId: "r1", companyName: "가나요양원", orderIndex: 0 }],
      qualifications: [], trainings: [], skills: [], items: [],
    } as never,
    new Date("2026-12-08T00:00:00Z"),
  );
  assert.equal(s.name, "홍길동");
  assert.equal(s.phone, "010-1234-5678");
  assert.equal(s.addressArea, "충남 서천군");
  assert.equal("address" in s, false);
  assert.equal("gender" in s, false);
  assert.equal("addressDetail" in s, false);
  assert.equal("photoUrl" in s, false);
  assert.equal(s.educations.length, 1);
  assert.equal(s.experiences[0].companyName, "가나요양원");
  assert.equal(s.takenAt, "2026-12-08T00:00:00.000Z");
  assert.equal(s.resumeVersion, 3);
});

test("주소는 시 · 도와 시 · 군 · 구까지만 남긴다", () => {
  assert.equal(addressToArea("경기 수원시 장안구 정자로 1"), "경기 수원시 장안구");
  assert.equal(addressToArea("서울 강남구 테헤란로 152"), "서울 강남구");
  assert.equal(addressToArea("세종특별자치시 한누리대로 2130"), "세종특별자치시");
  assert.equal(addressToArea("서울시강남구역삼동123-4 101호"), undefined);
  assert.equal(addressToArea("역삼동 123-4 101호"), undefined);
  assert.equal(addressToArea(""), undefined);
  assert.equal(addressToArea(undefined), undefined);
});

test("동의 문구의 보내는 항목이 사본 항목을 모두 밝힌다", () => {
  const text = directApplyConsentText("행복요양원");
  for (const label of ["이름", "연락처", "이메일", "생년월일", "사는 지역", "희망 직무", "자기소개", "학력", "경력", "자격증", "교육", "기술", "수상", "활동"]) {
    assert.ok(text.includes(label), `동의 문구에 "${label}" 이 없어요`);
  }
});

test("이력서 기타 항목(수상 · 프로젝트 · 활동 · 봉사 · 어학)이 모두 동의 문구에 있다", () => {
  const label: Record<ResumeItemSectionType, string> = {
    AWARD: "수상",
    PROJECT: "프로젝트",
    ACTIVITY: "활동",
    VOLUNTEER: "봉사",
    LANGUAGE: "어학",
  };
  const text = directApplyConsentText("행복요양원");
  for (const word of Object.values(label)) assert.ok(text.includes(word), `동의 문구에 "${word}" 이 없어요`);
});

const fullChildren = {
  educations: [{ id: "e", resumeId: "r1", schoolName: "서천고", orderIndex: 0 }],
  experiences: [{ id: "x", resumeId: "r1", companyName: "가나요양원", reasonForLeaving: "이사", orderIndex: 0 }],
  qualifications: [{ id: "q", resumeId: "r1", name: "요양보호사", orderIndex: 0 }],
  trainings: [{ id: "t", resumeId: "r1", name: "교육", orderIndex: 0 }],
  skills: [{ id: "s", resumeId: "r1", name: "운전", orderIndex: 0 }],
  items: [
    { id: "i1", resumeId: "r1", sectionType: "AWARD", title: "상", orderIndex: 0 },
    { id: "i2", resumeId: "r1", sectionType: "PROJECT", title: "프로젝트", orderIndex: 1 },
    { id: "i3", resumeId: "r1", sectionType: "LANGUAGE", title: "영어", orderIndex: 2 },
  ],
} as never;

test("뺀 항목은 DB에 남아 있어도 사본에 들어가지 않는다", () => {
  const r = { ...resume, sectionCodes: ["BASIC_INFO", "SUMMARY", "EDUCATION"], hasNoWorkExperience: true } as unknown as Resume;
  const s = buildResumeSnapshot(r, fullChildren, new Date("2026-12-08T00:00:00Z"));
  assert.equal(s.summary, "성실합니다");
  assert.equal(s.educations.length, 1);
  assert.equal(s.experiences.length, 0);
  assert.equal(s.qualifications.length, 0);
  assert.equal(s.trainings.length, 0);
  assert.equal(s.skills.length, 0);
  assert.equal(s.items.length, 0);
  assert.equal(s.hasNoWorkExperience, undefined);
  assert.equal(s.experienceHidden, true);
});

test("SUMMARY 를 빼면 자기소개도 빠진다", () => {
  const r = { ...resume, sectionCodes: ["BASIC_INFO", "EXPERIENCE"] } as unknown as Resume;
  const s = buildResumeSnapshot(r, fullChildren, new Date());
  assert.equal(s.summary, undefined);
  assert.equal(s.experiences[0].reasonForLeaving, "이사");
  assert.equal(s.experienceHidden, undefined);
  assert.equal(s.educations.length, 0);
});

test("고른 항목이 없으면 미리보기 기본 순서(모든 기본 항목)를 따른다", () => {
  const s = buildResumeSnapshot(resume, fullChildren, new Date());
  assert.equal(s.educations.length, 1);
  assert.equal(s.experiences.length, 1);
  assert.equal(s.qualifications.length, 1);
  assert.equal(s.trainings.length, 1);
  assert.equal(s.skills.length, 1);
  assert.equal(s.items.length, 3);
  assert.equal(s.summary, "성실합니다");
});

test("고른 항목이 없으면 양식의 항목을 따른다", () => {
  const s = buildResumeSnapshot(resume, fullChildren, new Date(), ["BASIC_INFO", "EDUCATION", "ACTIVITY"]);
  assert.equal(s.educations.length, 1);
  assert.equal(s.experiences.length, 0);
  assert.deepEqual(s.items.map((i) => i.sectionType).sort(), ["AWARD", "LANGUAGE"]);
});

test("PROJECT 와 ACTIVITY 는 각자 자기 기타 항목만 싣는다", () => {
  const r = { ...resume, sectionCodes: ["BASIC_INFO", "PROJECT"] } as unknown as Resume;
  const s = buildResumeSnapshot(r, fullChildren, new Date());
  assert.deepEqual(s.items.map((i) => i.sectionType), ["PROJECT"]);
});
