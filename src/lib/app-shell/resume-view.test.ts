import { test } from "node:test";
import assert from "node:assert/strict";
import type { ResumeDetail } from "@/types";
import {
  agentShort,
  appEditSections,
  removedSections,
  withSection,
  withoutSection,
  applyAutoFix,
  coverLetterDoneText,
  dropEmptyNewRows,
  experienceLeft,
  fixCurrentText,
  koreanAge,
  kstDotDate,
  mainFirst,
  periodText,
  resumeDoneText,
  reviewFixes,
  reviewScore,
  toSaveInput,
} from "./resume-view";

test("카드 날짜: 한국 날짜 두 자리, UTC 아침 9시 전은 다음 날", () => {
  assert.equal(kstDotDate("2026-12-04T15:30:00Z"), "12.05");
  assert.equal(kstDotDate("2026-12-04T14:59:00Z"), "12.04");
  assert.equal(kstDotDate("2026-12-31T16:00:00Z"), "01.01");
});

test("이력서 딱지: 남은 % · 100 이면 완성, 범위를 넘는 값은 자른다", () => {
  assert.deepEqual(resumeDoneText(83), { text: "17%만 더 채우면 완성", done: false });
  assert.deepEqual(resumeDoneText(100), { text: "완성했어요", done: true });
  assert.deepEqual(resumeDoneText(120), { text: "완성했어요", done: true });
  assert.deepEqual(resumeDoneText(0), { text: "100%만 더 채우면 완성", done: false });
  assert.deepEqual(resumeDoneText(99.6), { text: "완성했어요", done: true });
});

test("대표를 맨 앞에, 나머지 순서는 그대로", () => {
  const list = [
    { id: "a", isPrimary: false },
    { id: "b", isPrimary: true },
    { id: "c", isPrimary: false },
  ];
  assert.deepEqual(mainFirst(list).map((r) => r.id), ["b", "a", "c"]);
  assert.deepEqual(mainFirst([]), []);
});

test("자기소개서 딱지: 남은 문항 · 문항이 없으면 고르라고", () => {
  assert.deepEqual(coverLetterDoneText(5, 2), { text: "3문항만 더 채우면 완성", done: false });
  assert.deepEqual(coverLetterDoneText(5, 5), { text: "완성했어요", done: true });
  assert.deepEqual(coverLetterDoneText(0, 0), { text: "문항을 골라 주세요", done: false });
});

test("경험 남은 칸: 빈 칸 · 공백만 있는 칸을 센다", () => {
  assert.equal(experienceLeft({ situation: "a", task: "b", action: "c", result: "d" }), 0);
  assert.equal(experienceLeft({ situation: "a", task: "  " }), 3);
  assert.equal(experienceLeft({}), 4);
});

test("점검 기준 이름: 아는 양식은 짧은 이름, 모르는 양식은 DB 이름", () => {
  assert.deepEqual(agentShort({ code: "MIDLIFE", name: "중장년 재취업 이력서" }), { name: "중장년 재취업", why: "오래 쉰 기간 · 새 직무 도전을 어떻게 쓸지" });
  assert.deepEqual(agentShort({ code: "NEW", name: "새 양식", description: "설명" }), { name: "새 양식", why: "설명" });
  assert.deepEqual(agentShort({ name: "이름만" }), { name: "이름만", why: "" });
});

test("고칠 곳: 필수 먼저, 점수 영향 순, 점수 · 제목 기본값", () => {
  const fixes = reviewFixes({
    improvements: [
      { section: "SKILLS", severity: "suggestion", comment: "스킬", gain: 4 },
      { section: "SUMMARY", severity: "critical", comment: "소개", autoFix: { target: "summary", experienceIndex: null, text: "새 소개" } },
      { section: "EXPERIENCE", severity: "critical", comment: "경력", title: "경력 내용 보완", gain: 12 },
      { section: "PROJECT", severity: "info", comment: "기타", gain: 0.2 },
    ],
  });
  assert.deepEqual(
    fixes.map((f) => [f.title, f.must, f.gain, f.section]),
    [
      ["경력 내용 보완", true, 12, "EXPERIENCE"],
      ["한 줄 소개 정돈", true, 10, "SUMMARY"],
      ["할 수 있는 일 채우기", false, 4, "SKILLS"],
      ["내용 보완", false, 1, "BASIC_INFO"],
    ],
  );
  assert.equal(fixes[1].ai, "새 소개");
  assert.equal(fixes[0].ai, undefined);
});

test("점수: 고친 만큼 오르고 100 을 넘지 않는다", () => {
  const fixes = [
    { id: "a", gain: 10, must: true },
    { id: "b", gain: 8, must: true },
    { id: "c", gain: 4, must: false },
  ];
  assert.deepEqual(reviewScore(72, fixes, []), { score: 72, projected: 94, left: 3, mustLeft: 2 });
  assert.deepEqual(reviewScore(72, fixes, ["a"]), { score: 82, projected: 94, left: 2, mustLeft: 1 });
  assert.deepEqual(reviewScore(95, fixes, ["a", "b", "c"]), { score: 100, projected: 100, left: 0, mustLeft: 0 });
});

const DETAIL: ResumeDetail = {
  resume: {
    id: "r1",
    userId: "u1",
    sectionCodes: [],
    title: "요양보호사 지원용",
    summary: "",
    status: "draft",
    isPrimary: true,
    version: 1,
    completeness: 50,
    name: "가나다",
    phone: "01000000000",
    photoUrl: "https://example.com/p.jpg",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
  educations: [{ id: "new-edu-1", resumeId: "r1", schoolName: "", orderIndex: 0 }],
  experiences: [
    { id: "x1", resumeId: "r1", companyName: "○○요양원", position: "팀장", isCurrent: true, startDate: "2024-04", endDate: "2025-01-01", responsibilities: "돌봄", achievements: "칭찬", orderIndex: 3 },
    { id: "new-exp-2", resumeId: "r1", companyName: " ", isCurrent: false, orderIndex: 4 },
  ],
  qualifications: [{ id: "q1", resumeId: "r1", name: "요양보호사 1급", acquiredAt: "2025-03", userQualificationId: "uq", orderIndex: 0 }],
  trainings: [],
  skills: [
    { id: "s1", resumeId: "r1", name: "운전", orderIndex: 0 },
    { id: "new-skill-3", resumeId: "r1", name: "", orderIndex: 1 },
  ],
  items: [{ id: "i1", resumeId: "r1", sectionType: "AWARD", title: "봉사상", orderIndex: 0 }],
};

test("저장 값: 앱이 고치는 칸만 resume 에, 안 보이는 칸은 그대로, 앱에서 방금 더한 빈 줄은 빼고 순서를 새로", () => {
  const input = toSaveInput(DETAIL);
  assert.equal(input.resume.id, "r1");
  assert.equal(input.resume.photoUrl, "https://example.com/p.jpg"); // 앱에서도 사진을 넣고 빼므로 지금 값을 그대로 보낸다
  assert.equal(toSaveInput({ ...DETAIL, resume: { ...DETAIL.resume, photoUrl: undefined } }).resume.photoUrl, ""); // 없으면 "" = 빼기
  assert.deepEqual(input.resume.sectionCodes, []); // 앱에서도 항목을 빼고 다시 담으므로(12/10) 지금 값을 그대로 보낸다
  assert.equal(input.educations.length, 0);
  assert.equal(input.experiences.length, 1);
  assert.deepEqual(input.experiences[0], {
    companyName: "○○요양원",
    position: "팀장",
    isCurrent: true,
    startDate: "2024-04-01",
    endDate: undefined,
    responsibilities: "돌봄",
    achievements: "칭찬",
    orderIndex: 0,
  });
  assert.deepEqual(input.qualifications, [{ name: "요양보호사 1급", acquiredAt: "2025-03-01", orderIndex: 0 }]);
  assert.deepEqual(input.skills, [{ name: "운전", orderIndex: 0 }]);
  assert.deepEqual(input.items, [{ sectionType: "AWARD", title: "봉사상", orderIndex: 0 }]);
});

test("저장 값: DB 에서 온 줄은 칸이 비어 보여도 지우지 않는다(웹에서 직책 · 기간만 적은 경력 등)", () => {
  const fromWeb: ResumeDetail = {
    ...DETAIL,
    educations: [{ id: "e1", resumeId: "r1", schoolName: "", major: "사회복지", orderIndex: 0 }],
    experiences: [{ id: "x9", resumeId: "r1", companyName: "", position: "요양보호사", isCurrent: false, startDate: "2020-01", orderIndex: 0 }],
    qualifications: [{ id: "q9", resumeId: "r1", name: "", issuer: "산업인력공단", orderIndex: 0 }],
    skills: [],
  };
  const input = toSaveInput(fromWeb);
  assert.equal(input.educations.length, 1);
  assert.equal(input.experiences.length, 1);
  assert.equal(input.experiences[0].position, "요양보호사");
  assert.equal(input.qualifications.length, 1);
});

test("완성도용 값: 방금 더한 빈 줄은 세지 않는다", () => {
  const d = dropEmptyNewRows(DETAIL);
  assert.equal(d.educations.length, 0);
  assert.equal(d.experiences.length, 1);
  assert.equal(d.skills.length, 1);
});

test("완성도 · 저장 값: 방금 더한 줄에 기간 · 졸업 상태 · 재직 중만 골라도 남긴다", () => {
  const base = { ...DETAIL, educations: [], experiences: [], qualifications: [], trainings: [], skills: [] };
  const d = dropEmptyNewRows({
    ...base,
    experiences: [
      { id: "new-exp-1", resumeId: "r1", companyName: "", isCurrent: false, startDate: "2020-03", orderIndex: 0 },
      { id: "new-exp-2", resumeId: "r1", companyName: "", isCurrent: true, orderIndex: 1 },
      { id: "new-exp-3", resumeId: "r1", companyName: "", isCurrent: false, orderIndex: 2 },
    ],
    educations: [
      { id: "new-edu-1", resumeId: "r1", schoolName: "", graduationStatus: "GRADUATED", orderIndex: 0 },
      { id: "new-edu-2", resumeId: "r1", schoolName: "", orderIndex: 1 },
    ],
  });
  assert.deepEqual(d.experiences.map((e) => e.id), ["new-exp-1", "new-exp-2"]);
  assert.deepEqual(d.educations.map((e) => e.id), ["new-edu-1"]);
});

test("적용하기: 소개 · 경력 칸에 넣고, 없는 경력이면 null", () => {
  const a = applyAutoFix(DETAIL, { target: "summary", experienceIndex: null, text: "새 소개" });
  assert.equal(a?.resume.summary, "새 소개");
  const b = applyAutoFix(DETAIL, { target: "experience_achievements", experienceIndex: 0, text: "새 성과" });
  assert.equal(b?.experiences[0].achievements, "새 성과");
  assert.equal(b?.experiences[0].responsibilities, "돌봄");
  assert.equal(applyAutoFix(DETAIL, { target: "experience_responsibilities", experienceIndex: 5, text: "x" }), null);
  assert.equal(fixCurrentText(DETAIL, { autoFix: { target: "experience_responsibilities", experienceIndex: 0, text: "" } }), "돌봄");
  assert.equal(fixCurrentText(DETAIL, { autoFix: { target: "summary", experienceIndex: null, text: "" } }), "");
  assert.equal(fixCurrentText(DETAIL, {}), "");
});

test("고치기 구역: 기본정보 맨 위, 이력서 순서, 봉사 · 수상은 빼고 겹침 없음", () => {
  assert.deepEqual(appEditSections(["SUMMARY", "QUALIFICATION", "BASIC_INFO", "ACTIVITY", "EXPERIENCE"]), ["BASIC_INFO", "QUALIFICATION", "EXPERIENCE", "SUMMARY"]);
  assert.deepEqual(appEditSections([], ["BASIC_INFO", "SKILLS", "PROJECT"]), ["BASIC_INFO", "SKILLS"]);
  assert.deepEqual(appEditSections(null, null), ["BASIC_INFO", "EXPERIENCE", "EDUCATION", "QUALIFICATION", "TRAINING", "SKILLS", "SUMMARY"]);
});

test("기간 · 만 나이", () => {
  assert.equal(periodText("2020-03-01", "2024-02-01", false), "2020.03 ~ 2024.02");
  assert.equal(periodText("2024-04-01", undefined, true), "2024.04 ~ 지금");
  assert.equal(periodText(undefined, undefined, false), "");
  assert.equal(koreanAge("1962-12-20", new Date(2026, 11, 9)), 63);
  assert.equal(koreanAge("1962-12-01", new Date(2026, 11, 9)), 64);
});

test("항목 빼기 · 다시 담기: 고른 것이 없으면 양식의 항목에서, 다시 담을 때는 기본 순서 자리로", () => {
  const tpl = ["BASIC_INFO", "SUMMARY", "EXPERIENCE", "EDUCATION", "SKILLS"];
  assert.deepEqual(withoutSection("EDUCATION", [], tpl), ["BASIC_INFO", "SUMMARY", "EXPERIENCE", "SKILLS"]);
  assert.deepEqual(withoutSection("EDUCATION", ["BASIC_INFO", "EDUCATION"], tpl), ["BASIC_INFO"]);
  assert.deepEqual(withSection("EDUCATION", ["BASIC_INFO", "EXPERIENCE", "SKILLS"], tpl), ["BASIC_INFO", "EXPERIENCE", "EDUCATION", "SKILLS"]);
  assert.deepEqual(withSection("SKILLS", ["BASIC_INFO", "EXPERIENCE"], tpl), ["BASIC_INFO", "EXPERIENCE", "SKILLS"]);
  assert.deepEqual(withSection("SKILLS", ["BASIC_INFO", "SKILLS"], tpl), ["BASIC_INFO", "SKILLS"]);
  assert.deepEqual(removedSections(["BASIC_INFO", "EXPERIENCE", "SKILLS"], tpl), ["SUMMARY", "EDUCATION", "QUALIFICATION", "TRAINING"]);
});
