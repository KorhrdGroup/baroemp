import { test } from "node:test";
import assert from "node:assert/strict";
import type { CareerProfile, SupportProgram } from "@/types";
import { SimpleRuleBasedMatchingEngine } from "@/lib/matching/engine";
import { applySupportEnrichment } from "@/features/support/providers/apply-enrichment";
import type { NormalizedSupportProgram } from "@/features/support/providers/types";
import { normalizedSupportToSupportInput } from "@/features/support/providers/to-support-input";
import { canScoreForProfile } from "./match-candidates";
import {
  ageRangeToGroups,
  deriveRelatedJobCategories,
  deriveSupportEnrichment,
  deriveTargetAgeGroups,
  deriveTargetRegions,
  extractAgeRangeFromText,
  parseApplicationPeriod,
} from "./support-enrichment";

/*
  픽스처: 2026-12-09 gov24 serviceList 실제 응답(서비스명 LIKE 중장년 / 청년)에서 매칭에 쓰는 칸만 옮겼다.
  응답 칸: 서비스ID · 서비스명 · 서비스목적요약 · 지원대상 · 선정기준 · 신청기한 · 신청기한유형(8월 이후 새로 생김) ·
  소관기관명 · 소관기관유형 · 사용자구분 … (public-service-provider.ts 머리 주석 참고)
*/
const GOV24_ROWS = {
  midCareer: {
    서비스ID: "537000001450",
    서비스명: "거제시 중장년 재취업 자격증 응시료 지원사업",
    소관기관명: "경상남도 거제시",
    소관기관유형: "시군구",
    지원대상: "○ 주민등록상 거제시 거주 40~64세 이하 중장년층(1962~86년생)",
    신청기한: "상시신청",
    신청기한유형: "상시신청",
  },
  youthSaving: {
    서비스ID: "135200005013",
    서비스명: "자산형성지원사업(청년내일저축계좌)",
    소관기관명: "보건복지부",
    소관기관유형: "중앙행정기관",
    지원대상:
      "ㅇ 연령, 개인소득, 가구소득 3가지 모두 충족한 자    (가입연령) 신청 당시 만15~39세 이하    (소득기준) 월 10만원 이상 근로, 사업 소득 발생",
    신청기한: "2026.05.04~2026.05.20",
    신청기한유형: "기간설정",
  },
  youthFishery: {
    서비스ID: "119200000174",
    서비스명: "청년어촌정착지원",
    소관기관명: "해양수산부",
    지원대상:
      "○ 연령 : 사업 시행연도 기준 18세 이상 ~ 40세 미만  ○ 거주지 : 어업경영기반 해당 시군구에 실제 거주  ○ 어업경영 경력 : 40세 미만 수산업 경영 3년 이하",
    신청기한: "40세 미만 어업경영 3년 이하까지 신청",
  },
  midCareerCenter: {
    서비스ID: "149200000041",
    서비스명: "중장년내일센터",
    소관기관명: "고용노동부",
    지원대상: "○ 40대 이상 중장년 구직자, 재직자(퇴직예정자) 및 중장년 고용예정 사업주",
    신청기한: "중장년내일센터 서비스담당자 확인필요",
  },
  seniorExam: {
    서비스ID: "318000000420",
    서비스명: "중장년 어르신 국가자격시험 응시료 지원",
    소관기관명: "서울특별시 영등포구",
    지원대상: "연령: 40세 이상 거주기간: 신청일 기준 영등포구에 1개월 이상 주민등록을 하고 있는 자 근로이력: 신청일 현재 미취업자",
    신청기한: "매년 1월 1일 ~ 12월 10일",
  },
} as const;

/* ── 연령 ── */

test("지원대상 원문에서 신청 나이 범위를 읽는다", () => {
  assert.deepEqual(extractAgeRangeFromText(GOV24_ROWS.midCareer.지원대상), { min: 40, max: 64 });
  assert.deepEqual(extractAgeRangeFromText(GOV24_ROWS.youthSaving.지원대상), { min: 15, max: 39 });
  // "40세 미만" → 39
  assert.deepEqual(extractAgeRangeFromText(GOV24_ROWS.youthFishery.지원대상), { min: 18, max: 39 });
  assert.deepEqual(extractAgeRangeFromText("15세 이상 34세 이하 미취업 청년"), { min: 15, max: 34 });
  assert.deepEqual(extractAgeRangeFromText("만 65세 이상 어르신"), { min: 65 });
  assert.deepEqual(extractAgeRangeFromText("대표자가 만 39세 이하"), { max: 39 });
  assert.deepEqual(extractAgeRangeFromText(GOV24_ROWS.midCareerCenter.지원대상), { min: 40 });
  assert.deepEqual(extractAgeRangeFromText("20~30대 여성"), { min: 20, max: 39 });
});

test("자녀 · 부모 나이와 출생연도는 신청자 나이로 보지 않는다", () => {
  assert.deepEqual(extractAgeRangeFromText("만 18세 미만 아동을 양육하는 한부모가족"), {});
  assert.deepEqual(extractAgeRangeFromText("만 65세 이상 부모를 부양하는 가구"), {});
  assert.deepEqual(extractAgeRangeFromText("만 6세 이하 영유아"), {});
  assert.deepEqual(extractAgeRangeFromText("1962~86년생"), {});
  assert.deepEqual(extractAgeRangeFromText(undefined), {});
  // 어린이 · 초중고 학생 제도는 보호자가 신청한다 — 10대로 잡지 않는다(대학생은 본인)
  assert.deepEqual(extractAgeRangeFromText("만 12세 이하 어린이"), {});
  assert.deepEqual(extractAgeRangeFromText("관내 초등학생(만 13세 이하)"), {});
  assert.deepEqual(extractAgeRangeFromText("만 13세 이상 18세 이하 중학생 및 고등학생"), {});
  assert.deepEqual(extractAgeRangeFromText("만 19~24세 대학생"), { min: 19, max: 24 });
  assert.deepEqual(extractAgeRangeFromText("○ 어린이 - 만6세 이상 ~ 만13세 미만의 사람"), {});
  // 나열된 다른 항목의 "어린이" 때문에 65세를 버리지 않는다(운영: 구립 미술관 관람료 감면)
  assert.deepEqual(extractAgeRangeFromText("2. 보호자를 동반한 6세 이하의 어린이 3. 65세 이상의 사람"), { min: 65 });
  assert.deepEqual(extractAgeRangeFromText("6세 이하 어린이 및 65세 이상인 사람"), { min: 65 });
});

test("나이 범위 → 연령대. 너무 넓으면(성인 다섯 칸 이상) 비운다", () => {
  assert.deepEqual(ageRangeToGroups({ min: 40, max: 64 }), ["40s", "50s", "60s"]);
  assert.deepEqual(ageRangeToGroups({ min: 65 }), ["60s", "70plus"]);
  assert.deepEqual(ageRangeToGroups({ min: 15, max: 34 }), ["10s", "20s", "30s"]);
  assert.deepEqual(ageRangeToGroups({ min: 18, max: 64 }), []);
  assert.deepEqual(ageRangeToGroups({ min: 18 }), []);
  assert.deepEqual(ageRangeToGroups({}), []);
});

test("supportConditions 나이(JA0110/JA0111)가 있으면 원문보다 먼저 쓰고, 120세는 상한 없음으로 본다", () => {
  const base = { title: "청년 일경험 지원", targetDescription: "만 50세 이상" };
  assert.deepEqual(deriveTargetAgeGroups({ ...base, targetAgeMin: 15, targetAgeMax: 34 }), ["10s", "20s", "30s"]);
  assert.deepEqual(deriveTargetAgeGroups({ ...base, targetAgeMin: 60, targetAgeMax: 120 }), ["60s", "70plus"]);
  // 0~120 = 나이 제한 없음 → 원문 · 낱말로 넘어가지 않고 비운다
  assert.deepEqual(deriveTargetAgeGroups({ ...base, targetAgeMin: 0, targetAgeMax: 120 }), []);
});

test("숫자 나이가 없으면 청년 · 중장년 · 어르신 낱말로", () => {
  assert.deepEqual(deriveTargetAgeGroups({ title: "중장년1인가구 음료 배달", targetDescription: "중장년 1인 가구" }), [
    "40s",
    "50s",
    "60s",
  ]);
  assert.deepEqual(deriveTargetAgeGroups({ title: "청년 월세 지원", targetDescription: "무주택 청년" }), ["20s", "30s"]);
  assert.deepEqual(deriveTargetAgeGroups({ title: "어르신 일자리", targetDescription: "" }), ["60s", "70plus"]);
  // 청소년 ≠ 청년
  assert.deepEqual(deriveTargetAgeGroups({ title: "청소년 수련 활동", targetDescription: "" }), ["10s"]);
  // 청년 + 중장년 = 성인 다섯 칸 → 나이로 고르는 제도 아님
  assert.deepEqual(deriveTargetAgeGroups({ title: "청년·중장년 일자리", targetDescription: "" }), []);
  assert.deepEqual(deriveTargetAgeGroups({ title: "기초연금", targetDescription: "소득인정액 이하" }), []);
});

/* ── 지역 · 직종 ── */

test("지역: 광역 코드면 그 하나, 전국 · 모름은 비운다", () => {
  assert.deepEqual(deriveTargetRegions("gyeongnam"), ["gyeongnam"]);
  assert.deepEqual(deriveTargetRegions("national"), []);
  assert.deepEqual(deriveTargetRegions(undefined), []);
  assert.deepEqual(deriveTargetRegions("부산"), []);
});

test("직종: 직업 이름이 분명할 때만 회원 희망 직종 key 로", () => {
  assert.deepEqual(deriveRelatedJobCategories({ title: "요양보호사 자격취득 지원" }), ["care_worker"]);
  assert.deepEqual(deriveRelatedJobCategories({ title: "사회복지시설 종사자 처우개선" }), ["social_worker"]);
  assert.deepEqual(deriveRelatedJobCategories({ title: "법인택시 운수종사자 지원" }), ["logistics_driver"]);
  assert.deepEqual(deriveRelatedJobCategories({ title: "어린이집 보육교사 근무환경 개선" }), ["childcare"]);
  assert.deepEqual(deriveRelatedJobCategories({ title: "학교 조리실무사 건강검진" }), ["cook"]);
  // 혜택 이름에 섞인 낱말은 안 걸린다
  assert.deepEqual(deriveRelatedJobCategories({ title: "어르신 택시비 지원" }), []);
  assert.deepEqual(deriveRelatedJobCategories({ title: "장기요양 수급자 복지용구" }), []);
  assert.deepEqual(deriveRelatedJobCategories({ title: "행정복지센터 민원 안내" }), []);
});

/* ── 태그 ── */

test("태그는 회원 관심 태그와 같은 낱말로(진단 · 지원금 조회 행동 태그)", () => {
  const r = GOV24_ROWS.midCareer;
  const e = deriveSupportEnrichment({ title: r.서비스명, targetDescription: r.지원대상, category: "training", regionScope: "gyeongnam" });
  assert.deepEqual(e.targetAgeGroups, ["40s", "50s", "60s"]);
  assert.deepEqual(e.targetRegions, ["gyeongnam"]);
  for (const tag of ["교육지원관심", "중장년지원관심", "중장년", "재취업", "교육의향높음"]) {
    assert.ok(e.tags.includes(tag), `${tag} 없음: ${e.tags.join(",")}`);
  }
  // 65세 이상 노인 제도에는 "중장년"을 안 붙인다(40대 회원에게 기초연금이 올라오지 않게)
  const senior = deriveSupportEnrichment({ title: "기초연금", targetDescription: "만 65세 이상 어르신", category: "other" });
  assert.deepEqual(senior.targetAgeGroups, ["60s", "70plus"]);
  assert.ok(!senior.tags.includes("중장년"));
  // "교육" 한 낱말로 training 이 된 제도에는 "교육의향높음"을 안 붙인다
  const school = deriveSupportEnrichment({ title: "학교 밖 청소년 교육 지원", category: "training" });
  assert.ok(school.tags.includes("교육지원관심"));
  assert.ok(!school.tags.includes("교육의향높음"));

  // 원문에 "중장년"이 적혀 있으면(청년과 같이 적혀도) 붙인다
  assert.ok(deriveSupportEnrichment({ title: "청년·중장년 일자리", category: "employment" }).tags.includes("중장년"));
  assert.ok(
    deriveSupportEnrichment({ title: "재취업 구직자 교통비", targetDescription: "만 50세 이상 64세 이하 구직자", category: "employment" }).tags.includes("중장년"),
  );

  const driver = deriveSupportEnrichment({ title: "화물운송 종사자 안전교육", category: "other" });
  assert.ok(driver.tags.includes("운전배송관심"));
  assert.deepEqual(driver.relatedJobCategories, ["logistics_driver"]);
});

test("청년 · 신혼 제도(위 끝만 40대에 걸침)에는 '중장년'을 안 붙인다 — 운영 픽스처", () => {
  // 운영 support_programs 12-09: 청양군 "청년취업수당" — supportConditions 18~45세
  const youthAllowance = deriveSupportEnrichment({
    title: "청년취업수당",
    targetDescription: "○ 청양군에 거주하고 청양군 소재 기업체의 면접을 보거나 취업한 만18세~45세 청년 - 면접수당 : 공식적인 채용공고를 통한 면접 응시자",
    category: "employment",
    targetAgeMin: 18,
    targetAgeMax: 45,
  });
  assert.deepEqual(youthAllowance.targetAgeGroups, ["10s", "20s", "30s", "40s"]);
  assert.ok(!youthAllowance.tags.includes("중장년"), youthAllowance.tags.join(","));
  assert.ok(youthAllowance.tags.includes("청년"));

  // 운영: 의성군 "신혼부부 주거비용 지원" — "49세 이하 무주택 신혼부부"(청년이라는 말은 없다)
  const newlywed = deriveSupportEnrichment({
    title: "의성군 신혼부부 주거비용 지원(인구늘리기 시책)",
    targetDescription: "혼인신고일 이후 부부가 함께 의성군 내 동일 주소지에 6개월 이상 거주하고 있는 혼인신고 2년 내 49세 이하 무주택 신혼부부",
    category: "regional",
  });
  assert.ok(newlywed.targetAgeGroups.includes("40s"));
  assert.ok(!newlywed.tags.includes("중장년"), newlywed.tags.join(","));
});

/* ── 신청 기간 ── */

const KST_END = (d: string) => new Date(`${d}T23:59:59+09:00`).toISOString();
const KST_START = (d: string) => new Date(`${d}T00:00:00+09:00`).toISOString();

test("신청기한: 운영에 실제로 있는 꼴들", () => {
  const cases: Array<[string, string | undefined, string | undefined]> = [
    ["2026.05.04~2026.05.20", "2026-05-04", "2026-05-20"],
    ["2026-03-04 ~ 2026-04-06", "2026-03-04", "2026-04-06"],
    ["2026. 8. 3.(월) ~ 2026. 8. 26.(수)", "2026-08-03", "2026-08-26"],
    ["2026.1.19.~2.27.", "2026-01-19", "2026-02-27"],
    ["2025.12.31.~2026.1.30.", "2025-12-31", "2026-01-30"],
    ["2025.12.29 ~ 1.9.", "2025-12-29", "2026-01-09"],
    ["2026. 10.~2027. 4.", "2026-10-01", "2027-04-30"],
    ["2026-10 ~ 2026-11", "2026-10-01", "2026-11-30"],
    ["2026.4월~12월(예산소진시까지) (일정 변경 가능)", "2026-04-01", "2026-12-31"],
    ["2026년 1월 ~ 2026년 12월 11일", "2026-01-01", "2026-12-11"],
    ["2026. 9. 1.(화) 09:00~9. 10.(목) 18:00까지", "2026-09-01", "2026-09-10"],
    ["2025년 4월 8일(화) 10시 ~ 5월 8일(목) 17시", "2025-04-08", "2025-05-08"],
    ["2026.2.9.~11.30.까지(집중신청기간 : 2.9.~3.31.)", "2026-02-09", "2026-11-30"],
    ["2026년 6월 17일 ~ 30일", "2026-06-17", "2026-06-30"],
    ["2026.4~5월", "2026-04-01", "2026-05-31"],
    ["2026. 3. 3. 09:00 ~ 2026. 3. 23. 18:00", "2026-03-03", "2026-03-23"],
    ["2025/1/10~2025/12/12(또는 예산 소진 시까지)", "2025-01-10", "2025-12-12"],
    ["(2026년 2학기) (1차) 2026년 5월 22일~6월 22일 (2차) 2026년 8월 12일~ 9월 9일", "2026-05-22", "2026-09-09"],
    // 없는 날(4월 31일)은 그 달 끝으로
    ["2024-01-01~2024-04-31(시군별 상이할 수 있음)", "2024-01-01", "2024-04-30"],
    // 마감만 / 시작만
    ["2026. 2. 20.까지", undefined, "2026-02-20"],
    ["2026.2월까지", undefined, "2026-02-28"],
    ["2026년 2월 ~ 예산 소진 시까지", "2026-02-01", undefined],
    ["2026.5.1. ~예산 소진시까지", "2026-05-01", undefined],
    // 날짜 뒤 공백 + 시각이어도 날을 살린다(운영: 전남해양수산창업투자지원센터 — 예전엔 2월 말일로 잡혔다)
    ["2026.02.11.~2026.02.24 15시까지", "2026-02-11", "2026-02-24"],
    ["2026.02.24 15시까지", undefined, "2026-02-24"],
    ["2026. 2. 20.(금) 18:00까지", undefined, "2026-02-20"],
    // 날짜 뒤 "부터"는 범위 표시
    ["2026.3.1.부터 2026.3.31.까지", "2026-03-01", "2026-03-31"],
    ["2026년 3월 2일(월)부터 3월 20일(금)까지", "2026-03-02", "2026-03-20"],
    ["2026년 1월부터 당해년도 예산 소진 시까지 신청", "2026-01-01", undefined],
    // "/" 로 나뉜 다른 조각의 상대 기한(이내)은 버리고 기간은 살린다(운영: 대전형 1인 자영업자 유급병가 지원)
    ["2025. 3. 4. ~ 2026. 6. 30. (예산소진 시까지) / 신청기한: 퇴원일로부터 6개월 이내", "2025-03-04", "2026-06-30"],
  ];
  for (const [raw, start, end] of cases) {
    assert.deepEqual(
      parseApplicationPeriod(raw),
      { ...(start ? { applicationStartAt: KST_START(start) } : {}), ...(end ? { applicationEndAt: KST_END(end) } : {}) },
      raw,
    );
  }
});

test("신청기한: 연도 없는 반복 일정 · 날짜 하나뿐 · 말뿐인 것은 비운다", () => {
  for (const raw of [
    "상시신청",
    "접수기관 별 상이",
    "매년 1월 1일 ~ 12월 10일",
    "매년 1~2월",
    "2026년 하반기 예정",
    "2026년도 1분기",
    "2026.12.01.",
    "2026.3월",
    "40세 미만 어업경영 3년 이하까지 신청",
    // 운영 12-09: "~로부터"를 범위로 읽어 괄호 속 날짜가 마감으로 잡히던 3건 → 상대 기한이라 비운다
    "○ (급여)장해판정일로부터 3년 이내(2021.2.1. 1년이내에서 3년이내로 확대)", // 산재근로자 직업훈련 (예전 2021-02-01)
    "생식세포 채취일로부터 6개월 (2025.1.1. 을 포함하여 그 이후에 생식세포를 채취한 자일 것)", // 영구 불임예상 난자·정자 냉동 지원 (예전 2025-01-01)
    "태아 기형아 검사일로부터 6개월 이내(2026. 1. 1. 이후인 건에 한하여 지원)", // 35세 이상 고위험 임산부 기형아 검사비 (예전 2026-01-01)
    // 보장기간 + 사고일로부터 N년 이내 청구 — 신청 기간이 아니다
    "2026. 3. 2.  ~ 2027. 3. 1. 기간 중에 발생한 사고에 대해 사고발생일로부터 3년 이내 청구 가능",
    "보장기간(2024.1.27.~2025.1.26.) 중 발생한 사고에 대해 3년이내 신청",
    "사고발생일(2024. 2. 1. 이후 발생한 사고부터 접수가능)로부터 3년이내 신청 가능",
    "",
    undefined,
  ]) {
    assert.deepEqual(parseApplicationPeriod(raw), {}, String(raw));
  }
});

/* ── 동기화 경로 + 매칭 엔진 ── */

function normalizedFromRow(row: (typeof GOV24_ROWS)[keyof typeof GOV24_ROWS], extra: Partial<NormalizedSupportProgram> = {}) {
  return {
    externalSource: "public_service",
    externalId: row.서비스ID,
    title: row.서비스명,
    organizationName: row.소관기관명,
    targetDescription: row.지원대상,
    applicationPeriod: row.신청기한,
    isActive: true,
    rawPayload: { ...row },
    fetchedAt: "2026-12-09T00:00:00.000Z",
    ...extra,
  } satisfies NormalizedSupportProgram;
}

test("applySupportEnrichment: 빈 칸만 채우고 Provider 값은 지킨다, upsert 입력까지 이어진다", () => {
  const enriched = applySupportEnrichment(
    normalizedFromRow(GOV24_ROWS.youthSaving, { category: "employment", regionScope: "national" }),
  );
  assert.deepEqual(enriched.targetAgeGroups, ["10s", "20s", "30s"]);
  assert.equal(enriched.applicationEndAt, KST_END("2026-05-20"));
  const input = normalizedSupportToSupportInput(enriched);
  assert.deepEqual(input.targetAgeGroups, ["10s", "20s", "30s"]);
  assert.deepEqual(input.targetRegions, []);
  assert.ok(input.tags?.includes("청년"));

  const mockLike = applySupportEnrichment(
    normalizedFromRow(GOV24_ROWS.youthSaving, { targetAgeGroups: ["50s"], tags: ["경력단절"], applicationEndAt: "2030-01-01T00:00:00.000Z" }),
  );
  assert.deepEqual(mockLike.targetAgeGroups, ["50s"]);
  assert.ok(mockLike.tags?.includes("경력단절") && mockLike.tags.includes("청년"));
  assert.equal(mockLike.applicationEndAt, "2030-01-01T00:00:00.000Z");
});

function asProgram(n: NormalizedSupportProgram, id: string): SupportProgram {
  const input = normalizedSupportToSupportInput(n);
  return {
    ...input,
    id,
    summary: input.summary ?? "",
    description: input.description ?? "",
    category: input.category ?? "other",
    supportType: input.supportType ?? "other",
    targetConditions: input.targetConditions ?? [],
    targetAgeGroups: input.targetAgeGroups ?? [],
    tags: input.tags ?? [],
    status: "published",
    isActive: true,
    createdAt: "2026-12-09T00:00:00.000Z",
    updatedAt: "2026-12-09T00:00:00.000Z",
  };
}

const profile = (p: Partial<CareerProfile>): CareerProfile =>
  ({ userId: "u1", desiredJobCategories: [], interestTags: [], ...p }) as CareerProfile;

test("보강 전(지금 운영과 같음)은 0점, 보강 후에는 매칭 엔진이 점수를 준다", () => {
  const engine = new SimpleRuleBasedMatchingEngine();
  const raw = normalizedFromRow(GOV24_ROWS.midCareer, { category: "training", regionScope: "gyeongnam" });
  const before = asProgram(raw, "before");
  const after = asProgram(applySupportEnrichment(raw), "after");

  const member = profile({ ageGroup: "50s", region: "gyeongnam", interestTags: ["중장년", "재취업"] });
  assert.equal(engine.matchSupportProgramsForProfile(member, [before]).length, 0);
  assert.equal(canScoreForProfile(before, member), false);

  const [match] = engine.matchSupportProgramsForProfile(member, [after]);
  assert.ok(match, "보강 후 매칭 결과가 있어야 한다");
  assert.equal(canScoreForProfile(after, member), true);
  // 연령대 25 + 지역 15 + 태그 2개 × 10
  assert.equal(match.score, 60);
  assert.deepEqual(
    match.reasons.map((r) => r.ruleKey).sort(),
    ["age_group", "interest_tag", "region"],
  );

  // 다른 지역 · 다른 연령대 회원은 태그로만(지역 · 연령대 점수 없음)
  const [other] = engine.matchSupportProgramsForProfile(profile({ ageGroup: "20s", region: "seoul", interestTags: ["재취업"] }), [after]);
  assert.equal(other.score, 10);
});

test("회원 태그에 '#'가 붙어 있어도(지원금 조회 행동 태그) 보강 태그와 맞는다", () => {
  const engine = new SimpleRuleBasedMatchingEngine();
  const program = asProgram(
    applySupportEnrichment(normalizedFromRow(GOV24_ROWS.midCareer, { category: "training", regionScope: "gyeongnam" })),
    "hash",
  );
  assert.ok(program.tags.includes("교육지원관심") && !program.tags.some((t) => t.startsWith("#")));
  const [match] = engine.matchSupportProgramsForProfile(profile({ interestTags: ["#교육지원관심", "#중장년지원관심"] }), [program]);
  assert.ok(match, "'#' 붙은 회원 태그로도 점수가 나야 한다");
  assert.equal(match.score, 20);
  // 같은 태그가 '#' 유무로 두 번 있어도 한 번만 센다
  const [once] = engine.matchSupportProgramsForProfile(profile({ interestTags: ["#교육지원관심", "교육지원관심"] }), [program]);
  assert.equal(once.score, 10);
});

test("희망 직종이 같은 회원에게 직종 점수", () => {
  const engine = new SimpleRuleBasedMatchingEngine();
  const program = asProgram(
    applySupportEnrichment({
      externalSource: "public_service",
      externalId: "x1",
      title: "요양보호사 자격취득 교육비 지원",
      organizationName: "어느 시",
      category: "training",
      regionScope: "national",
      isActive: true,
      rawPayload: {},
      fetchedAt: "2026-12-09T00:00:00.000Z",
    }),
    "care",
  );
  const [match] = engine.matchSupportProgramsForProfile(profile({ desiredJobCategories: ["care_worker"] }), [program]);
  assert.ok(match);
  assert.ok(match.reasons.some((r) => r.ruleKey === "job_category"));
});

test("전남광주통합특별시 기관: 통합 광역 · 광역 단위 기관은 광주 · 전남 둘 다, 광주 자치구는 광주만, 전남 시군은 전남만(12-10)", () => {
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시"), ["gwangju", "jeonnam"]);
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시교육청"), ["gwangju", "jeonnam"]);
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시도시공사"), ["gwangju", "jeonnam"]);
  for (const district of ["동구", "서구", "남구", "북구", "광산구"]) {
    assert.deepEqual(deriveTargetRegions("jeonnam", `전남광주통합특별시 ${district}`), ["gwangju"], district);
  }
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시광산구시설관리공단"), ["gwangju"]);
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시 영암군"), ["jeonnam"]);
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시 순천시"), ["jeonnam"]);
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시순천의료원"), ["jeonnam"]);
  // 다른 기관은 그대로 대표 지역 하나
  assert.deepEqual(deriveTargetRegions("gwangju", "광주광역시 서구"), ["gwangju"]);
  assert.deepEqual(deriveTargetRegions("national", "전남광주통합특별시"), []);
});

test("전남광주통합특별시 통합 광역 제도도 제목 · 지원대상에 한쪽 말이 있으면 그쪽만(12-10)", () => {
  const org = "전남광주통합특별시";
  const regions = (title: string, targetDescription?: string) => deriveTargetRegions("jeonnam", org, { title, targetDescription });
  // 전남만: 운영 예
  assert.deepEqual(regions("전남형 신중년 희망 일자리장려금 지원"), ["jeonnam"]);
  assert.deepEqual(regions("북한이탈주민 전남형 일자리 지원"), ["jeonnam"]);
  assert.deepEqual(regions("청년 취업자 주거비 지원", "○ 도내 거주 18세~45세 청년 노동자 및 사업자"), ["jeonnam"]);
  assert.deepEqual(regions("조선업 퇴직자 희망채용 장려금 지원", "조선업 관련 기업 퇴직자 중 적용 기준일 이후 조선업 신규 취업자"), ["jeonnam"]);
  assert.deepEqual(regions("조선업 신규 취업자 이주정착금 지원", "적용 기준일 이후 조선업 관련 기업 신규 취업자"), ["jeonnam"]);
  assert.deepEqual(regions("완도수목원 정원관리사 양성교육", "전라남도 도민"), ["jeonnam"]);
  assert.deepEqual(regions("전라남도-시군 출생기본소득 지원"), ["jeonnam"]);
  assert.deepEqual(regions("x", "전라남도 거주 청년"), ["jeonnam"]);
  // 광주만
  assert.deepEqual(regions("광주청년구직활동수당 지원사업"), ["gwangju"]);
  assert.deepEqual(regions("광주형 청년일자리 공제", "○ (청년) 전남광주통합특별시 광주 소재 중소기업에 정규직으로 재직"), ["gwangju"]);
  assert.deepEqual(regions("(재)빛고을장학재단 장학금(학업장려)"), ["gwangju"]);
  assert.deepEqual(regions("x", "광주광역시 거주 1년 이상"), ["gwangju"]);
  // 둘 다 나오거나 아무 말이 없으면 둘 다
  assert.deepEqual(regions("지역공동체일자리사업", "○ 취업취약계층"), ["gwangju", "jeonnam"]);
  assert.deepEqual(regions("x", "광주 거주 또는 도내 거주자"), ["gwangju", "jeonnam"]);
  assert.deepEqual(regions("x", "전남광주통합특별시에 주민등록상 주소지가 1년 이상"), ["gwangju", "jeonnam"]);
  // 통합 이름 안의 "광주" · 비슷한 낱말은 한쪽 말로 치지 않는다
  assert.deepEqual(regions("x", "전남광주 거주 청년"), ["gwangju", "jeonnam"]);
  assert.deepEqual(regions("x", "지원 한도내에서 지급"), ["gwangju", "jeonnam"]);
  assert.deepEqual(regions("x", "주소지 시·군·구에 신청"), ["gwangju", "jeonnam"]);
  assert.deepEqual(regions("귀농어귀촌인 창업 지원", "직업군인, 조선업 고용조정자는 우대"), ["gwangju", "jeonnam"]);
  // 기관명이 이미 한쪽이면 원문을 보지 않는다
  assert.deepEqual(deriveTargetRegions("gwangju", "전남광주통합특별시 서구", { title: "전남형 일자리" }), ["gwangju"]);
  assert.deepEqual(deriveTargetRegions("jeonnam", "전남광주통합특별시 영암군", { title: "광주형 일자리" }), ["jeonnam"]);
  // 동기화가 부르는 deriveSupportEnrichment 도 제목 · 지원대상을 넘긴다
  assert.deepEqual(
    deriveSupportEnrichment({ title: "광주청년구직활동수당 지원사업", regionScope: "gwangju", organizationName: org }).targetRegions,
    ["gwangju"],
  );
});
