import type { AgeGroup, Region } from "@/types";
import { mergedJeonnamGwangjuRegions, REGION_LABELS } from "@/lib/labels";
import { extractSupportInterestTags } from "./support-tag-rules";

/**
 * 지원금(gov24) 원문에서 매칭에 쓰는 칸을 규칙으로 채운다 — 대상 연령대 · 지역 · 관련 직종 · 태그 · 신청 시작/마감.
 *
 * 12-09 전수조사: 운영 support_programs 10,972건 모두 target_age_groups · target_regions ·
 * related_job_categories · tags 가 빈 배열, application_end_at 은 null 이었다. gov24 Provider 가 처음
 * (b8fc7b1)부터 이 칸들을 만든 적이 없어서다. 매칭 엔진(matchSupportProgramsForProfile)은 이 네 칸이
 * 겹칠 때만 점수를 주므로 "맞는 지원금"이 늘 0건이었다.
 *
 * 원칙: 원문에 분명히 적힌 것만 채운다. 애매하면 비워 둔다(틀린 값보다 빈 값이 낫다).
 * 동기화(support-sync.service)와 기존 1만 건 백필(scripts/backfill-support-enrichment.ts)이 같은 함수를 쓴다.
 */

export interface SupportEnrichmentInput {
  title: string;
  summary?: string;
  /** gov24 "지원대상" */
  targetDescription?: string;
  /** gov24 "신청기한" 원문 */
  applicationPeriod?: string;
  /** deriveSupportCategory 결과(employment/training/regional/other) */
  category?: string;
  regionScope?: string;
  /** 운영기관 이름. "전남광주통합특별시 …"는 대표 지역 하나로 못 담아 이 이름으로 지역 목록을 정한다. */
  organizationName?: string;
  /** supportConditions(JA0110/JA0111)에서 온 신청 가능 나이. 있으면 원문보다 먼저 쓴다. */
  targetAgeMin?: number;
  targetAgeMax?: number;
}

export interface SupportEnrichment {
  targetAgeGroups: AgeGroup[];
  targetRegions: Region[];
  relatedJobCategories: string[];
  tags: string[];
  applicationStartAt?: string;
  applicationEndAt?: string;
}

/* ───────────────────────── 연령 ───────────────────────── */

const AGE_GROUP_RANGES: Array<{ group: AgeGroup; min: number; max: number }> = [
  { group: "10s", min: 10, max: 19 },
  { group: "20s", min: 20, max: 29 },
  { group: "30s", min: 30, max: 39 },
  { group: "40s", min: 40, max: 49 },
  { group: "50s", min: 50, max: 59 },
  { group: "60s", min: 60, max: 69 },
  { group: "70plus", min: 70, max: 200 },
];
const ADULT_GROUPS: AgeGroup[] = ["20s", "30s", "40s", "50s", "60s", "70plus"];
/**
 * 성인 연령대 여섯 칸 가운데 이만큼 이상 걸치면 "나이로 고르는 제도가 아니다"로 보고 비운다.
 * 예: 만 19~64세 → 20s~60s 다섯 칸 → 비움. 비우지 않으면 거의 모든 회원이 "연령대 일치" 25점을 받는다.
 */
const AGE_GROUP_MAX_ADULT_SPAN = 5;

/** 나이 숫자 바로 앞뒤(±8자)에 이런 말이 있으면 신청자 나이가 아니라 자녀 · 부모 나이로 본다. */
const NOT_APPLICANT_AGE = /자녀|아동|영유아|유아|아이(?!디어)|손자|손녀|출생아|미성년|부모|부양|배우자|태아|영아|신생아/;

/**
 * 어린이 · 초중고 학생 제도("만 12세 이하 어린이", "만18세 이하 초중고등학생")도 10대 회원이 아니라 보호자가 신청하는 것이라
 * 신청자 나이로 안 본다("대학생"은 본인이라 남긴다). 다만 감면 제도처럼 대상을 나열한 글이 많아서
 * ("6세 이하 어린이 및 65세 이상인 사람") 이 낱말은 같은 항목 안(나열 구분 전까지)에 있을 때만 본다.
 */
const CHILD_STUDENT_AGE = /어린이|아기|초등|중학생|고등학생|(?<!대)학생/;
/** 나열 구분: ○ · ※ · 쉼표 · " - " · 및 · 또는 · "3." 같은 번호 · 닫는 괄호 뒤 공백. */
const LIST_BREAK = /[○●※,;/]|\s[-–]\s|및|또는|(?:^|\s)\d{1,2}\.\s|\)\s/g;

export interface AgeRange {
  min?: number;
  max?: number;
}

function sameItemAround(text: string, start: number, end: number): string {
  let before = text.slice(Math.max(0, start - 8), start);
  let after = text.slice(end, Math.min(text.length, end + 8));
  const breaksBefore = [...before.matchAll(LIST_BREAK)];
  if (breaksBefore.length > 0) {
    const last = breaksBefore[breaksBefore.length - 1];
    before = before.slice(last.index! + last[0].length);
  }
  const breakAfter = after.search(LIST_BREAK);
  if (breakAfter >= 0) after = after.slice(0, breakAfter);
  return `${before}${text.slice(start, end)}${after}`;
}

function isApplicantAge(text: string, start: number, end: number): boolean {
  const around = text.slice(Math.max(0, start - 8), Math.min(text.length, end + 8));
  if (NOT_APPLICANT_AGE.test(around)) return false;
  return !CHILD_STUDENT_AGE.test(sameItemAround(text, start, end));
}

const plausible = (n: number) => n >= 10 && n <= 120;

/**
 * 지원대상 원문에서 신청 가능 나이를 읽는다.
 *  - "만 19~39세", "18세 이상 ~ 40세 미만", "15세 이상 34세 이하", "40~64세 이하" → 범위
 *  - "만 65세 이상" / "39세 이하" → 한쪽 끝
 *  - "40대 이상", "20~30대" → 연령대
 * 자녀 · 부모 나이("만 6세 미만 자녀")와 10세 미만 숫자는 버린다. 범위가 거꾸로면 모른다로 둔다.
 */
export function extractAgeRangeFromText(raw?: string): AgeRange {
  if (!raw) return {};
  const text = raw.replace(/[∼〜～]/g, "~").replace(/\s+/g, " ");

  // 1) 범위: A세(이상) ~ (만) B세(이하/미만) · A ~ B세 · A세 이상 B세 이하
  const RANGE = /(\d{1,3})\s*세?\s*(?:이상|부터)?\s*(?:~|-|에서)\s*(?:만\s*)?(\d{1,3})\s*세\s*(이하|미만|까지)?|(\d{1,3})\s*세\s*이상\s*,?\s*(?:만\s*)?(\d{1,3})\s*세\s*(이하|미만)/g;
  // 자녀 · 학생 나이로 버린 범위 — 그 안의 한쪽 끝("13세 이상")을 3)에서 다시 줍지 않게 기억한다.
  const rejected: Array<[number, number]> = [];
  for (const m of text.matchAll(RANGE)) {
    const min = Number(m[1] ?? m[4]);
    let max = Number(m[2] ?? m[5]);
    if ((m[3] ?? m[6]) === "미만") max -= 1;
    // "만6세 이상 ~ 만13세 미만"처럼 10세 아래에서 시작해 18세 안에서 끝나는 범위는 어린이 범위 — 끝 숫자도 3)에서 줍지 않는다
    // ("9세~24세 청소년"은 20대 초반까지 걸치므로 예전처럼 둔다).
    if (min < 10 && plausible(max) && max <= 18) rejected.push([m.index!, m.index! + m[0].length]);
    if (!plausible(min) || !plausible(max) || min > max) continue;
    if (!isApplicantAge(text, m.index!, m.index! + m[0].length)) {
      rejected.push([m.index!, m.index! + m[0].length]);
      continue;
    }
    return { min, max };
  }
  const inRejected = (i: number) => rejected.some(([a, b]) => i >= a && i < b);

  // 2) 연령대: "20~30대", "40대 이상", "50대"
  const DECADE = /(\d)0\s*(?:~|-)\s*(\d)0\s*대|(\d)0\s*대\s*(이상)?/g;
  for (const m of text.matchAll(DECADE)) {
    if (!isApplicantAge(text, m.index!, m.index! + m[0].length)) continue;
    if (m[1] && m[2]) {
      const min = Number(m[1]) * 10;
      const max = Number(m[2]) * 10 + 9;
      if (plausible(min) && min <= max) return { min, max };
      continue;
    }
    const min = Number(m[3]) * 10;
    if (!plausible(min)) continue;
    return m[4] ? { min } : { min, max: min + 9 };
  }

  // 3) 한쪽 끝: "만 65세 이상", "39세 이하", "40세 미만"
  let min: number | undefined;
  let max: number | undefined;
  const BOUND = /(\d{1,3})\s*세\s*(이상|초과|이하|미만)/g;
  for (const m of text.matchAll(BOUND)) {
    const n = Number(m[1]);
    if (!plausible(n) || inRejected(m.index!)) continue;
    if (!isApplicantAge(text, m.index!, m.index! + m[0].length)) continue;
    if ((m[2] === "이상" || m[2] === "초과") && min === undefined) min = m[2] === "초과" ? n + 1 : n;
    if ((m[2] === "이하" || m[2] === "미만") && max === undefined) max = m[2] === "미만" ? n - 1 : n;
  }
  if (min !== undefined && max !== undefined && min > max) return {};
  const out: AgeRange = {};
  if (min !== undefined) out.min = min;
  if (max !== undefined) out.max = max;
  return out;
}

/** 나이 범위 → 걸치는 연령대. 범위가 너무 넓으면(성인 다섯 칸 이상) 나이로 고르는 제도가 아니라서 비운다. */
export function ageRangeToGroups(range: AgeRange): AgeGroup[] {
  if (range.min === undefined && range.max === undefined) return [];
  const min = range.min ?? 0;
  const max = range.max ?? 200;
  const groups = AGE_GROUP_RANGES.filter((g) => g.max >= min && g.min <= max).map((g) => g.group);
  const adultSpan = groups.filter((g) => ADULT_GROUPS.includes(g)).length;
  return adultSpan >= AGE_GROUP_MAX_ADULT_SPAN ? [] : groups;
}

/** 숫자 나이가 없을 때만 쓰는 낱말 규칙(제목 · 지원대상). */
const AGE_KEYWORDS: Array<{ pattern: RegExp; groups: AgeGroup[] }> = [
  { pattern: /청소년/, groups: ["10s"] },
  { pattern: /청년/, groups: ["20s", "30s"] },
  { pattern: /중장년|중·장년|신중년|장년/, groups: ["40s", "50s", "60s"] },
  { pattern: /노인|어르신|고령자|노년/, groups: ["60s", "70plus"] },
];

export function deriveTargetAgeGroups(input: SupportEnrichmentInput): AgeGroup[] {
  // 1) supportConditions 숫자(120 은 상한 없음으로 들어온다)
  if (input.targetAgeMin !== undefined || input.targetAgeMax !== undefined) {
    const max = input.targetAgeMax !== undefined && input.targetAgeMax >= 100 ? undefined : input.targetAgeMax;
    const min = input.targetAgeMin !== undefined && input.targetAgeMin > 0 ? input.targetAgeMin : undefined;
    return ageRangeToGroups({ min, max });
  }
  // 2) 지원대상 원문의 숫자 나이
  const range = extractAgeRangeFromText(input.targetDescription);
  if (range.min !== undefined || range.max !== undefined) return ageRangeToGroups(range);
  // 3) 낱말(청년 · 중장년 · 어르신)
  const text = `${input.title} ${input.targetDescription ?? ""}`;
  const groups = new Set<AgeGroup>();
  for (const rule of AGE_KEYWORDS) if (rule.pattern.test(text)) rule.groups.forEach((g) => groups.add(g));
  const ordered = AGE_GROUP_RANGES.map((g) => g.group).filter((g) => groups.has(g));
  return ordered.filter((g) => ADULT_GROUPS.includes(g)).length >= AGE_GROUP_MAX_ADULT_SPAN ? [] : ordered;
}

/* ───────────────────────── 지역 ───────────────────────── */

const REGION_CODES = new Set(Object.keys(REGION_LABELS));

/**
 * 대표 지역(region_scope)이 광역 코드면 그 하나. 전국 · 모름이면 빈 배열(전국은 따로 "전국 대상"으로 다룬다).
 * 운영기관이 "전남광주통합특별시"(통합 광역 · 광역 단위 기관)면 광주 · 전남 둘 다, 광주 자치구면 광주만, 전남 시군이면 전남만(12-10).
 * 통합 광역이라도 제목 · 지원대상(text)에 한쪽만 받는다는 말("전남형" · "도내 거주" · "광주청년")이 있으면 그쪽만.
 * 지역 비교(등급 계산 · 어드민 후보 · 목록 거르기)는 이 목록을 region_scope 보다 먼저 본다.
 */
export function deriveTargetRegions(
  regionScope?: string,
  organizationName?: string,
  text?: { title?: string; targetDescription?: string },
): Region[] {
  if (regionScope === "national") return [];
  const merged = mergedJeonnamGwangjuRegions(organizationName, text);
  if (merged) return merged;
  return regionScope && REGION_CODES.has(regionScope) ? [regionScope as Region] : [];
}

/* ───────────────────────── 직종 ───────────────────────── */

/**
 * 직업 이름이 분명히 적힌 것만 직종 묶음(job-category-groups 의 key)으로. 회원 희망 직종과 같은 말이다.
 * "택시비 지원"처럼 혜택 이름에 섞인 낱말은 안 걸리게 직업을 뜻하는 꼴(기사 · 종사자 · 원)까지 본다.
 */
const JOB_CATEGORY_RULES: Array<{ key: string; pattern: RegExp }> = [
  { key: "care_worker", pattern: /요양\s?보호사|요양\s?종사자|방문\s?요양/ },
  { key: "social_worker", pattern: /사회\s?복지사|사회복지\s?(?:시설\s?)?종사자/ },
  {
    key: "logistics_driver",
    pattern:
      /운수\s?종사자|택시\s?(?:기사|운전자|운수)|화물\s?(?:차|운송|운전)|버스\s?(?:기사|운전)|(?:배송|택배|운전)\s?기사|대리\s?운전|배달\s?(?:노동자|라이더|종사자)|운전\s?(?:원|직|종사자)/,
  },
  { key: "office_admin", pattern: /사무\s?(?:직|원|보조|행정)|행정\s?(?:보조|인턴|도우미)|전산\s?회계|컴퓨터\s?활용\s?능력/ },
  { key: "facility_cleaning", pattern: /환경\s?미화|미화원|청소\s?(?:원|노동자|근로자|용역)|시설\s?관리\s?(?:원|직|종사자)/ },
  { key: "cook", pattern: /조리\s?(?:사|원|종사자|실무사)|급식\s?종사자/ },
  { key: "security", pattern: /경비\s?(?:원|노동자|근로자|직)|보안\s?요원/ },
  { key: "nurse_assistant", pattern: /간호\s?조무사|간호\s?인력/ },
  { key: "childcare", pattern: /보육\s?(?:교사|교직원)|어린이집\s?(?:교사|교직원|종사자)|아이\s?돌보미/ },
];

export function deriveRelatedJobCategories(input: Pick<SupportEnrichmentInput, "title" | "summary" | "targetDescription">): string[] {
  const text = `${input.title} ${input.summary ?? ""} ${input.targetDescription ?? ""}`;
  return JOB_CATEGORY_RULES.filter((r) => r.pattern.test(text)).map((r) => r.key);
}

/* ───────────────────────── 태그 ───────────────────────── */

/**
 * 회원 관심 태그(career_profiles.interest_tags)와 같은 낱말만 붙인다 — 엔진은 글자가 같아야 점수를 준다.
 * 회원 쪽 태그는 진단(tag-generator: 중장년 · 재취업 · 교육의향높음 · 복지관심 …)과
 * 지원금 조회 행동(support-tag-rules: 교육지원관심 · 취업지원관심 …)에서 온다.
 */
const JOB_INTEREST_TAGS: Record<string, string> = {
  care_worker: "복지관심",
  social_worker: "복지관심",
  childcare: "복지관심",
  logistics_driver: "운전배송관심",
  office_admin: "사무행정관심",
  facility_cleaning: "시설관리관심",
};

const TEXT_TAG_RULES: Array<{ tag: string; pattern: RegExp }> = [
  { tag: "재취업", pattern: /재취업|재고용|구직|실업|미취업|취업\s?(?:지원|성공|준비|알선)/ },
  { tag: "경력단절", pattern: /경력\s?단절|경단녀|새일\s?센터|새로일하기/ },
  { tag: "청년", pattern: /청년/ },
];

const MID_CAREER_WORD = /중장년|중·장년|신중년/;
const YOUTH_WORD = /청년/;
const UNDER_40_GROUPS: AgeGroup[] = ["10s", "20s", "30s"];

/**
 * 진단 태그 "중장년"(40대 이상 회원에게 붙는다)을 이 제도에 붙일지.
 *  - 원문에 "중장년 · 신중년"이 적혀 있으면 붙인다.
 *  - 아니면 대상 나이가 40~50대에서 시작할 때만(10 · 20 · 30대가 섞이면 안 됨) — "49세 이하 신혼부부",
 *    "18~45세 청년"처럼 위 끝만 40대에 걸친 제도에 붙으면 40 · 50대 회원에게 청년 · 신혼 제도가 올라온다(12-09 운영 107건).
 *  - "청년"이 적힌 제도는 나이로는 붙이지 않는다.
 *  - 65세 이상 노인 제도도 안 붙인다(40대 회원에게 기초연금이 올라오지 않게 — 노인 제도는 연령대 점수로 충분하다).
 */
function isMidCareerProgram(text: string, targetAgeGroups: AgeGroup[]): boolean {
  if (MID_CAREER_WORD.test(text)) return true;
  if (YOUTH_WORD.test(text)) return false;
  if (targetAgeGroups.some((g) => UNDER_40_GROUPS.includes(g))) return false;
  return targetAgeGroups.some((g) => g === "40s" || g === "50s");
}

const TRAINING_INTENT = /훈련|자격|배움카드|교육비|수강|직무\s?교육|역량\s?(?:강화|개발)|능력\s?개발/;

export function deriveSupportTags(
  input: Pick<SupportEnrichmentInput, "title" | "summary" | "targetDescription" | "category">,
  targetAgeGroups: AgeGroup[],
  relatedJobCategories: string[],
): string[] {
  const tags = new Set<string>(extractSupportInterestTags({ category: input.category ?? "other", targetAgeGroups }));
  const text = `${input.title} ${input.summary ?? ""} ${input.targetDescription ?? ""}`;
  for (const rule of TEXT_TAG_RULES) if (rule.pattern.test(text)) tags.add(rule.tag);
  if (isMidCareerProgram(text, targetAgeGroups)) tags.add("중장년");
  // 진단 태그 "교육의향높음" ↔ 직업훈련 · 자격 제도. category "training" 은 "교육" 한 낱말로도 붙어(교육청 · 안전교육)
  // 너무 넓으므로 훈련 · 자격 · 배움카드 · 교육비 같은 말이 제목 · 요약에 있을 때만.
  if (input.category === "training" && TRAINING_INTENT.test(`${input.title} ${input.summary ?? ""}`)) tags.add("교육의향높음");
  for (const key of relatedJobCategories) {
    const tag = JOB_INTEREST_TAGS[key];
    if (tag) tags.add(tag);
  }
  return [...tags];
}

/* ───────────────────────── 신청 기간 ───────────────────────── */

interface DateToken {
  start: number;
  end: number;
  year?: number;
  yearExplicit: boolean;
  month: number;
  day?: number;
}

/**
 * 날짜 조각: "2026.01.19" · "2026. 1. 19." · "2026-09-15" · "2026년 5월 22일" · "2026.3." · "2026-10" · "6월 22일" · "2.27."
 * 연도 없는 조각은 뒤에 월 표시(월 · . · - · /)가 있어야 날짜로 본다(맨숫자 "3년" · "10시" 는 안 걸린다).
 * 일 자리 숫자 바로 뒤에 "시" · ":" 가 오면 시각이라 일로 안 본다("2026.3. 10시"). 공백 뒤 시각("2026.02.24 15시")은
 * 날을 살린다 — 예전에는 공백 + 숫자도 막아서 24일이 버려지고 그 달 말일로 잡혔다.
 */
const DATE_TOKEN =
  /(?:(20\d{2})\s*(?:년도?|[.\-/])\s*)?(\d{1,2})(?!\s*(?:분기|차|회|학기|개월|년|세|시|명|%|만|천|원|억|:))\s*(월|[.\-/](?!\s*\d{3}))?\s*(?:(\d{1,2})(?!\d|\s*(?:시|:))\s*(?:일|\.)?)?/g;

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function scanDateTokens(text: string): DateToken[] {
  const tokens: DateToken[] = [];
  let lastYear: number | undefined;
  for (const m of text.matchAll(DATE_TOKEN)) {
    const yearExplicit = Boolean(m[1]);
    const month = Number(m[2]);
    const hasMonthSep = Boolean(m[3]);
    // 연도도 월 표시도 없으면 날짜가 아니다. 월 표시 없이 일까지 붙은 것도 버린다.
    if (!yearExplicit && !hasMonthSep) continue;
    if (!hasMonthSep && m[4]) continue;
    if (month < 1 || month > 12) continue;
    const day = hasMonthSep && m[4] ? Number(m[4]) : undefined;
    if (day !== undefined && (day < 1 || day > 31)) continue;
    if (yearExplicit) lastYear = Number(m[1]);
    tokens.push({
      start: m.index!,
      end: m.index! + m[0].trimEnd().length,
      year: yearExplicit ? Number(m[1]) : lastYear,
      yearExplicit,
      month,
      day,
    });
  }
  return tokens.filter((t) => t.year !== undefined);
}

/** KST 하루의 시작/끝을 ISO(UTC)로. 마감은 그날 23:59:59 KST 로 둔다(화면은 KST 날짜로 읽는다). */
function kstStartIso(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 9 * 3600 * 1000).toISOString();
}
function kstEndIso(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59) - 9 * 3600 * 1000).toISOString();
}

function tokenStart(t: DateToken): string {
  return kstStartIso(t.year!, t.month, Math.min(t.day ?? 1, lastDayOfMonth(t.year!, t.month)));
}
function tokenEnd(t: DateToken): string {
  const last = lastDayOfMonth(t.year!, t.month);
  return kstEndIso(t.year!, t.month, Math.min(t.day ?? last, last));
}

/** 날짜 뒤 (요일) · 시각을 건너 "까지"가 오는지. */
const DEADLINE_AFTER_DATE = /^\s*(?:\([^)]{1,3}\))?\s*(?:\d{1,2}\s*(?::\s*\d{2}|시(?:\s*\d{1,2}\s*분)?)\s*)?\)?\s*까지/;

/** "~" 앞뒤로 이만큼 안에 있는 날짜만 그 범위의 시작 · 끝으로 본다(멀리 떨어진 전화번호 등 차단). */
const RANGE_WINDOW = 14;
const YEAR_MIN = 2015;
const YEAR_MAX = 2040;

/**
 * gov24 "신청기한" 원문 → 신청 시작 · 마감.
 * 연도(20xx)가 적힌 것만 읽는다 — "매년 1월", "상시신청", "접수기관 별 상이"는 비운다.
 * 차수가 여럿이면 가장 이른 시작 · 가장 늦은 마감. "~ 예산 소진 시까지"는 시작만. "2026.2.20.까지"는 마감만.
 * 날짜 하나만 덩그러니 있으면(시작인지 마감인지 모름) 비운다.
 */
export function parseApplicationPeriod(raw?: string): { applicationStartAt?: string; applicationEndAt?: string } {
  if (!raw || !/20\d{2}/.test(raw)) return {};
  // "사고발생일로부터 3년 이내" 같은 상대 기한이 든 조각은 통째로 버린다 — 그 안의 날짜는 신청 기간이 아니다
  // ("(2021.2.1. 1년이내에서 3년이내로 확대)" · "보장기간(2024.1.27.~2025.1.26.) 중 사고 3년이내 신청").
  // "/" · 줄바꿈으로 나뉜 다른 조각의 기간은 살린다("2025. 3. 4. ~ 2026. 6. 30. / 신청기한: 퇴원일로부터 6개월 이내").
  const kept = raw
    .split(/\s\/\s|\n/)
    .filter((part) => !/이내/.test(part))
    .join(" / ");
  if (!/20\d{2}/.test(kept)) return {};
  const text = kept
    .replace(/[∼〜～]/g, "~")
    .replace(/\s[-–—]\s/g, " ~ ")
    // 날짜 바로 뒤 "부터"만 범위 표시로 본다("2026.3.1.부터" · "2026년 1월부터" · "3. 2.(월)부터" · "09:00부터").
    // "장해판정일로부터" · "생식세포 채취일로부터" · "고용한 날부터"는 기준일이라 바꾸지 않는다
    // — 예전에는 모두 "~"로 바꿔 괄호 속 날짜("(2025.1.1. 을 포함하여 그 이후…)")가 마감으로 잡혔다.
    .replace(/(?<=(?:\d|\d\s*[일월시]|\d{1,2}:\d{2}|[.)])\s*)부터/g, "~")
    .replace(/\s+/g, " ");
  const tokens = scanDateTokens(text);
  if (tokens.length === 0) return {};

  const starts: DateToken[] = [];
  const ends: DateToken[] = [];
  const used = new Set<DateToken>();

  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "~") continue;
    const before = [...tokens].reverse().find((t) => t.end <= i && i - t.end <= RANGE_WINDOW);
    const after = tokens.find((t) => t.start > i && t.start - i <= RANGE_WINDOW);
    if (before && !used.has(before)) {
      starts.push(before);
      used.add(before);
    }
    if (after) {
      // "2025.12.29 ~ 1.9." 처럼 연도 없는 끝이 시작보다 이른 달이면 이듬해다.
      if (!after.yearExplicit && before && after.month < before.month) {
        after.year = before.year! + 1;
      }
      ends.push(after);
      used.add(after);
    } else if (before?.day !== undefined) {
      // "2026년 6월 17일 ~ 30일" — 끝에 일만 있으면 시작과 같은 달
      const dayOnly = /^\s*(\d{1,2})\s*일/.exec(text.slice(i + 1));
      const day = dayOnly ? Number(dayOnly[1]) : undefined;
      if (day !== undefined && day >= before.day && day <= 31) {
        ends.push({ ...before, start: i + 1, end: i + 1 + dayOnly![0].length, yearExplicit: false, day });
      }
    }
  }

  // "2026. 2. 20.까지" · "2026.02.24 15시까지" · "2026. 2. 20.(금) 18:00까지" — 범위에 안 쓰인 날짜 바로 뒤의 "까지"
  for (const t of tokens) {
    if (used.has(t)) continue;
    if (DEADLINE_AFTER_DATE.test(text.slice(t.end, t.end + 24))) {
      ends.push(t);
      used.add(t);
    }
  }

  const inRange = (t: DateToken) => t.year! >= YEAR_MIN && t.year! <= YEAR_MAX;
  const startIsos = starts.filter(inRange).map(tokenStart).sort();
  const endIsos = ends.filter(inRange).map(tokenEnd).sort();
  const applicationStartAt = startIsos[0];
  const applicationEndAt = endIsos[endIsos.length - 1];
  if (applicationStartAt && applicationEndAt && applicationEndAt < applicationStartAt) return {};

  const out: { applicationStartAt?: string; applicationEndAt?: string } = {};
  if (applicationStartAt) out.applicationStartAt = applicationStartAt;
  if (applicationEndAt) out.applicationEndAt = applicationEndAt;
  return out;
}

/* ───────────────────────── 합치기 ───────────────────────── */

export function deriveSupportEnrichment(input: SupportEnrichmentInput): SupportEnrichment {
  const targetAgeGroups = deriveTargetAgeGroups(input);
  const relatedJobCategories = deriveRelatedJobCategories(input);
  return {
    targetAgeGroups,
    targetRegions: deriveTargetRegions(input.regionScope, input.organizationName, {
      title: input.title,
      targetDescription: input.targetDescription,
    }),
    relatedJobCategories,
    tags: deriveSupportTags(input, targetAgeGroups, relatedJobCategories),
    ...parseApplicationPeriod(input.applicationPeriod),
  };
}
