import { test } from "node:test";
import assert from "node:assert/strict";
import { jobCategoryFromKey, jobPlaceText, lowSalaryNotice, toJobRow, validateEmployerJobForm, type EmployerJobForm } from "./job-post";

const NOW = new Date("2026-12-08T03:00:00Z");
const base: EmployerJobForm = {
  title: "주간 요양보호사 구해요",
  categoryKey: "care_worker",
  address: "충남 서천군 서천읍 군청로 57",
  addressDetail: "",
  sido: "충남",
  sigungu: "서천군",
  workType: "part_time",
  salaryType: "hourly",
  salaryAmount: 12000,
  workDays: "월~금",
  workHours: "09:00~13:00",
  description: "어르신 식사 · 이동 도움",
  preferred: "",
  midlifeWelcome: true,
  careerAny: true,
  deadline: "2026-12-31",
  contactName: "김사장",
};

test("정상 폼은 통과", () => {
  assert.equal(validateEmployerJobForm(base, NOW).ok, true);
});

test("필수 칸이 비면 칸별 오류", () => {
  const r = validateEmployerJobForm({ ...base, title: " ", description: "", contactName: "" }, NOW);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.ok(r.errors.title);
    assert.ok(r.errors.description);
    assert.ok(r.errors.contactName);
  }
});

test("마감일은 오늘 이후 60일 안", () => {
  const past = validateEmployerJobForm({ ...base, deadline: "2026-12-07" }, NOW);
  assert.equal(past.ok, false);
  const far = validateEmployerJobForm({ ...base, deadline: "2027-02-07" }, NOW);
  assert.equal(far.ok, false);
  const edge = validateEmployerJobForm({ ...base, deadline: "2027-02-06" }, NOW);
  assert.equal(edge.ok, true);
});

test("달력에 없는 날짜는 막는다", () => {
  assert.equal(validateEmployerJobForm({ ...base, deadline: "2026-12-32" }, NOW).ok, false);
  assert.equal(validateEmployerJobForm({ ...base, deadline: "2027-01-00" }, NOW).ok, false);
  assert.equal(validateEmployerJobForm({ ...base, deadline: "2027-01-32" }, NOW).ok, false);
});

test("마감일 범위는 한국 날짜로 본다(한국 12-09 00:30 이면 12-08 은 지난 날짜)", () => {
  const kstAfterMidnight = new Date("2026-12-08T15:30:00Z");
  assert.equal(validateEmployerJobForm({ ...base, deadline: "2026-12-08" }, kstAfterMidnight).ok, false);
  assert.equal(validateEmployerJobForm({ ...base, deadline: "2026-12-09" }, kstAfterMidnight).ok, true);
});

test("주소가 비면 처음 안내 문구가 나온다", () => {
  const r = validateEmployerJobForm({ ...base, address: "", sido: "" }, NOW);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.errors.address, "근무지 주소를 검색해 골라 주세요.");
});

test("모르는 시 · 도, 0원 급여는 막는다", () => {
  assert.equal(validateEmployerJobForm({ ...base, sido: "도쿄" }, NOW).ok, false);
  assert.equal(validateEmployerJobForm({ ...base, salaryAmount: 0 }, NOW).ok, false);
});

test("직종 키 → 공고 직종 코드(목록 필터의 앞자리와 맞게)", () => {
  assert.equal(jobCategoryFromKey("care_worker"), "5501");
  assert.equal(jobCategoryFromKey("other"), "other");
  assert.equal(jobCategoryFromKey("모름"), "other");
});

test("jobs 행: 출처 · 주인 · 지역 · 급여 글자", () => {
  const row = toJobRow(base, { userId: "u1", businessId: "b1", businessName: "행복요양원", businessNumber: "2208162517" }, NOW);
  assert.equal(row.source, "direct");
  assert.equal(row.external_source, "employer_board");
  assert.equal(row.owner_user_id, "u1");
  assert.equal(row.employer_business_id, "b1");
  assert.equal(row.company_name, "행복요양원");
  assert.equal(row.business_registration_number, "2208162517");
  assert.equal(row.region, "chungnam");
  assert.equal(row.region_sigungu, "서천군");
  assert.equal(row.salary_type, "hourly");
  assert.equal(row.salary_text, "12000원");
  assert.equal(row.salary_min, 12000);
  assert.equal(row.is_beginner_friendly, true);
  assert.equal(row.career_requirement, "any");
  assert.deepEqual(row.recommended_age_groups, ["50s", "60s"]);
  assert.equal(row.apply_deadline, "2026-12-31T00:00:00.000Z");
  assert.equal(row.status, "published");
  assert.equal(row.is_active, true);
});

test("칸별 길이 상한(주소 200 · 시도/시군구 30 · 요일/시간 50 · 담당자 30)", () => {
  const long = (n: number) => "가".repeat(n + 1);
  const err = (patch: Partial<EmployerJobForm>) => {
    const r = validateEmployerJobForm({ ...base, ...patch }, NOW);
    return r.ok ? null : r.errors;
  };
  assert.equal(err({ address: long(200) })?.address, "주소가 너무 길어요.");
  assert.ok(err({ sido: "충남" + long(30) })?.sido);
  assert.ok(err({ sigungu: long(30) })?.sigungu);
  assert.ok(err({ workDays: long(50) })?.workDays);
  assert.ok(err({ workHours: long(50) })?.workHours);
  assert.ok(err({ contactName: long(30) })?.contactName);
  assert.equal(validateEmployerJobForm({ ...base, workDays: "가".repeat(50), contactName: "가".repeat(30) }, NOW).ok, true);
});

test("시군구만 있고 시도가 비면 거절", () => {
  const r = validateEmployerJobForm({ ...base, sido: "", sigungu: "서천군" }, NOW);
  assert.equal(r.ok, false);
});

test("시급은 최저시급(2026년 10,320원) 미만이면 막고, 일급 · 월급은 막지 않는다", () => {
  const low = validateEmployerJobForm({ ...base, salaryType: "hourly", salaryAmount: 10319 }, NOW);
  assert.equal(low.ok, false);
  if (!low.ok) assert.match(low.errors.salaryAmount ?? "", /10,320원/);
  assert.equal(validateEmployerJobForm({ ...base, salaryType: "hourly", salaryAmount: 10320 }, NOW).ok, true);
  assert.equal(validateEmployerJobForm({ ...base, salaryType: "daily", salaryAmount: 50000 }, NOW).ok, true);
  assert.equal(validateEmployerJobForm({ ...base, salaryType: "monthly", salaryAmount: 1000000 }, NOW).ok, true);
});

test("근무 시간 \"시간 협의\"도 받는다", () => {
  assert.equal(validateEmployerJobForm({ ...base, workHours: "시간 협의" }, NOW).ok, true);
});

test("월급 50만 원 · 일급 3만 원 미만이면 안내만 하고 저장은 막지 않는다(정책 4)", () => {
  assert.match(lowSalaryNotice("monthly", 12_000) ?? "", /월급이 12,000원이 맞나요/);
  assert.match(lowSalaryNotice("daily", 10_320) ?? "", /일급이/);
  assert.equal(lowSalaryNotice("monthly", 500_000), null);
  assert.equal(lowSalaryNotice("daily", 30_000), null);
  assert.equal(lowSalaryNotice("hourly", 100), null);
  assert.equal(lowSalaryNotice("monthly", 0), null);
  assert.equal(lowSalaryNotice("monthly", Number.NaN), null);
  const r = validateEmployerJobForm({ ...base, salaryType: "monthly", salaryAmount: 12_000 }, NOW);
  assert.equal(r.ok, true);
});

test("상세 주소: 앞뒤 공백을 떼고 저장, 비면 null · 근무지 한 줄은 도로명 + 상세", () => {
  const v = validateEmployerJobForm({ ...base, addressDetail: "  2층 201호 " }, NOW);
  assert.equal(v.ok, true);
  if (!v.ok) return;
  assert.equal(v.value.addressDetail, "2층 201호");
  const row = toJobRow(v.value, { userId: "u", businessId: "b", businessName: "상호", businessNumber: "1234567890" }, NOW);
  assert.equal(row.address, "충남 서천군 서천읍 군청로 57");
  assert.equal(row.address_detail, "2층 201호");
  assert.equal(row.location_detail, "충남 서천군 서천읍 군청로 57 2층 201호");
  const empty = validateEmployerJobForm(base, NOW);
  assert.ok(empty.ok);
  if (empty.ok) assert.equal(toJobRow(empty.value, { userId: "u", businessId: "b", businessName: "상호", businessNumber: "1234567890" }, NOW).address_detail, null);
  assert.equal(jobPlaceText("군청로 57", undefined), "군청로 57");
  assert.equal(jobPlaceText("군청로 57", " "), "군청로 57");
});

test("상세 주소는 100자까지", () => {
  const r = validateEmployerJobForm({ ...base, addressDetail: "가".repeat(101) }, NOW);
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors.addressDetail);
  assert.equal(validateEmployerJobForm({ ...base, addressDetail: "가".repeat(100) }, NOW).ok, true);
});
