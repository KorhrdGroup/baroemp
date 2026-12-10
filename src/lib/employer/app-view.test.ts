import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOSS_CATEGORIES,
  ageFrom,
  appliedLabel,
  bossCategoryOf,
  bossJobState,
  buildBossAlerts,
  careerLine,
  daysUntil,
  monthDayLabel,
  normalizeShopPhone,
  pickBossCategory,
  toApplicantDetail,
  toApplicantSummary,
  toBossJobCard,
  townOf,
  ymdAfterDays,
  type BossApplicantSummary,
} from "./app-view";
import { EMPLOYER_SOURCE, PENDING_REVIEW } from "./constants";
import type { EmployerResumeSnapshot } from "./resume-snapshot";

// 2026-12-10 10:00 KST
const NOW = new Date("2026-12-10T01:00:00Z");

test("직종 여덟 칸: 앱 일곱 + 기타, 기타는 other", () => {
  assert.equal(BOSS_CATEGORIES.length, 8);
  assert.equal(BOSS_CATEGORIES[7].id, "other");
  assert.equal(bossCategoryOf("5501"), "care_worker");
  assert.equal(bossCategoryOf("other"), "other");
  assert.equal(bossCategoryOf(undefined), "other");
  assert.equal(pickBossCategory("cook"), "cook");
  assert.equal(pickBossCategory("childcare"), "childcare");
  assert.equal(pickBossCategory("<script>"), "");
});

test("날짜: 한국 날짜 기준 n일 뒤 · 남은 날 · 월일", () => {
  assert.equal(ymdAfterDays(NOW, 7), "2026-12-17");
  // 한국 자정 직전(UTC 14:59)도 같은 한국 날짜
  assert.equal(ymdAfterDays(new Date("2026-12-10T14:59:00Z"), 0), "2026-12-10");
  assert.equal(ymdAfterDays(new Date("2026-12-10T15:00:00Z"), 0), "2026-12-11");
  assert.equal(daysUntil("2026-12-13", NOW), 3);
  assert.equal(daysUntil("2026-12-10T00:00:00.000Z", NOW), 0);
  assert.equal(daysUntil("2026-12-09", NOW), -1);
  assert.equal(monthDayLabel("2026-12-24T00:00:00.000Z"), "12월 24일");
});

test("지원 시각: 오늘 · 어제 · 그 전", () => {
  assert.equal(appliedLabel("2026-12-10T01:12:00Z", NOW), "오늘 오전 10:12");
  assert.equal(appliedLabel("2026-12-09T07:30:00Z", NOW), "어제 오후 4:30");
  assert.equal(appliedLabel("2026-12-07T03:00:00Z", NOW), "12월 7일");
  assert.equal(appliedLabel("2026-12-10T03:05:00Z", new Date("2026-12-10T04:00:00Z")), "오늘 오후 12:05");
});

test("공고 상태: 게시 중 · 확인 대기 · 숨김 · 마감", () => {
  const base = { isActive: true, externalSource: EMPLOYER_SOURCE, applyDeadline: "2026-12-20T00:00:00.000Z", hiddenReason: undefined, closedAt: undefined };
  assert.equal(bossJobState(base, NOW), "open");
  assert.equal(bossJobState({ ...base, isActive: false, hiddenReason: PENDING_REVIEW }, NOW), "pending");
  assert.equal(bossJobState({ ...base, isActive: false, hiddenReason: PENDING_REVIEW, closedAt: "2026-12-09T00:00:00Z" }, NOW), "closed");
  assert.equal(bossJobState({ ...base, isActive: false, hiddenReason: "reports" }, NOW), "hidden");
  assert.equal(bossJobState({ ...base, applyDeadline: "2026-12-09T00:00:00.000Z" }, NOW), "closed");
  // 마감일 당일은 게시 중
  assert.equal(bossJobState({ ...base, applyDeadline: "2026-12-10T00:00:00.000Z" }, NOW), "open");
});

test("다시 올리기: 숨김 · 확인 대기 글은 마감일이 지나도 못 한다(웹과 같게)", () => {
  const job = {
    id: "j1",
    title: "주방 보조",
    isActive: true,
    externalSource: EMPLOYER_SOURCE,
    applyDeadline: "2026-12-09T00:00:00.000Z",
    isBeginnerFriendly: false,
  } as unknown as Parameters<typeof toBossJobCard>[0]["job"];
  const card = (j: typeof job) => toBossJobCard({ job: j, applicantCount: 0, newCount: 0 }, NOW);
  assert.equal(card(job).state, "closed");
  assert.equal(card(job).canReopen, true);
  const pendingPast = card({ ...job, isActive: false, hiddenReason: PENDING_REVIEW });
  assert.equal(pendingPast.state, "closed");
  assert.equal(pendingPast.canReopen, false);
  assert.equal(card({ ...job, isActive: false, hiddenReason: "reports" }).canReopen, false);
});

test("만 나이 · 동네", () => {
  assert.equal(ageFrom("1963-12-10", NOW), 63);
  assert.equal(ageFrom("1963-12-11", NOW), 62);
  assert.equal(ageFrom("19631211", NOW), 62);
  assert.equal(ageFrom(undefined, NOW), undefined);
  assert.equal(townOf("경기 수원시 영통구"), "수원시 영통구");
  assert.equal(townOf("서울"), "서울");
  assert.equal(townOf(undefined), undefined);
});

function snap(over: Partial<EmployerResumeSnapshot> = {}): EmployerResumeSnapshot {
  return {
    takenAt: "2026-12-09T07:30:00Z",
    resumeVersion: 1,
    title: "이력서",
    name: "김영희",
    phone: "010-1234-5678",
    birthDate: "1963-03-01",
    addressArea: "경기 수원시 영통구",
    summary: "성실하게 일해요",
    desiredJobTitle: "요양보호사",
    educations: [],
    experiences: [],
    qualifications: [],
    trainings: [],
    skills: [],
    items: [],
    ...over,
  };
}

const exp = (startDate: string, endDate?: string, isCurrent = false) =>
  ({ id: startDate, resumeId: "r", companyName: "○○센터", startDate, endDate, isCurrent, orderIndex: 0 }) as EmployerResumeSnapshot["experiences"][number];

test("경력 한 줄: 년 · 개월 · 곳 · 없음 · 뺌", () => {
  assert.equal(careerLine(snap(), NOW), "경력 없음");
  assert.equal(careerLine(snap({ experiences: [exp("2022-03", "2025-02")] }), NOW), "경력 3년");
  assert.equal(careerLine(snap({ experiences: [exp("2026-05", undefined, true)] }), NOW), "경력 8개월");
  assert.equal(careerLine(snap({ experiences: [exp("언젠가")] }), NOW), "경력 1곳");
  assert.equal(careerLine(snap({ experienceHidden: true }), NOW), undefined);
});

test("지원자 요약 · 자세히: 사본이 지워졌으면 purged", () => {
  const app = { id: "a1", jobId: "j1", status: "submitted", createdAt: "2026-12-10T01:12:00Z", snapshot: snap({ qualifications: [{ id: "q", resumeId: "r", name: "요양보호사 1급", issuer: "보건복지부", acquiredAt: "2021-05-01", orderIndex: 0 }] }) };
  const s = toApplicantSummary(app, NOW);
  assert.equal(s.name, "김영희");
  assert.equal(s.age, 63);
  assert.equal(s.town, "수원시 영통구");
  assert.equal(s.career, "경력 없음");
  assert.equal(s.appliedText, "오늘 오전 10:12");
  assert.equal(s.purged, false);
  const d = toApplicantDetail(app, NOW);
  assert.equal(d.license, "요양보호사 1급");
  assert.deepEqual(d.licenses[0], { key: "q", name: "요양보호사 1급", org: "보건복지부 · 2021" });
  assert.equal(d.phone, "010-1234-5678");
  const gone = toApplicantDetail({ ...app, snapshot: null }, NOW);
  assert.equal(gone.purged, true);
  assert.equal(gone.name, "지원자");
  assert.equal(gone.phone, undefined);
  // 모르는 상태는 열람으로 보인다
  assert.equal(toApplicantSummary({ ...app, status: "weird" }, NOW).status, "viewed");
});

test("알림: 새 지원 · 마감 3일 안, 설정을 끄면 빠진다", () => {
  const applicants: BossApplicantSummary[] = [
    { id: "a1", jobId: "j1", name: "김영희", age: 63, status: "submitted", appliedText: "오늘 오전 10:12", purged: false },
    { id: "a2", jobId: "j1", name: "박철수", status: "viewed", appliedText: "어제", purged: false },
  ];
  const jobs = [
    { id: "j1", title: "주간 요양보호사", state: "open" as const },
    { id: "j2", title: "주방 보조", state: "open" as const },
    { id: "j3", title: "마감 공고", state: "closed" as const },
  ];
  const deadlines = { j1: "2026-12-13T00:00:00.000Z", j2: "2026-12-20T00:00:00.000Z", j3: "2026-12-11T00:00:00.000Z" };
  const all = buildBossAlerts({ applicants, jobs, deadlines, notify: { newApplicant: true, deadline: true }, now: NOW });
  assert.deepEqual(
    all.map((a) => [a.kind, a.title, a.sub]),
    [
      ["apply", "김영희님(63세)이 지원했어요", "주간 요양보호사"],
      ["due", "공고 마감이 3일 남았어요", "주간 요양보호사"],
    ],
  );
  assert.equal(all[0].href, "/employer/applicants?job=j1");
  assert.equal(buildBossAlerts({ applicants, jobs, deadlines, notify: { newApplicant: false, deadline: false }, now: NOW }).length, 0);
});

test("업체 대표 번호: 숫자 · 하이픈만, 비우면 지움", () => {
  assert.equal(normalizeShopPhone("031-000-0000"), "031-000-0000");
  assert.equal(normalizeShopPhone(" 02 123 4567 "), "021234567");
  assert.equal(normalizeShopPhone(""), null);
  assert.equal(normalizeShopPhone("010-12"), undefined);
  assert.equal(normalizeShopPhone("전화 주세요"), undefined);
});
