/*
  앱 일자리 목록(확정안 lists.tsx ListFinal = ListB v="final", 12/9 5차)의 순수 계산. 서버(첫 쪽 · 더 보기 · 건수)와 화면이 같은 함수로
  주소 ↔ 조건을 오간다. 테스트: app-jobs-view.test.ts (node --import tsx --test)

  주소는 웹 /jobs 와 같은 이름을 쓴다(keyword · region · sgg · category · beginner · closingSoon · direct · pay · payMin · sort).
  앱 홈 "… 더 보기"(/jobs?beginner=1&sort=latest 등) · 지도 "목록" · 직업진단 결과 링크가 앱에서도 그대로 걸리게.
  앱에만 있는 것: work(근무 형태 — 확정안 조건 판의 "근무 형태", 웹 검색바에는 없다) · sort=near(가까운 순, 위치는 주소가 아니라 쿠키로 — app-jobs-near.ts).
  지역: region 이 없으면 회원 희망 지역(웹과 같은 기본), region=all 이면 전국.
*/
import type { JobSortOrder, Region, WorkType } from "@/types";
import { REGION_LABELS, WORK_TYPE_LABELS } from "@/lib/labels";
import { JOB_CATEGORY_GROUPS, parseJobCategories } from "@/lib/jobs/job-category-groups";
import { SIGUNGU_BY_REGION } from "@/lib/regions/sigungu-list";
import { appCategoryLabel } from "./app-job-categories";
import {
  parseSalaryAtLeast,
  parseSalaryUnit,
  salaryFilterShortLabel,
  type SalaryFilterUnit,
} from "@/lib/jobs/salary-filter";
import { isPublicEmployer } from "@/features/app-ui/app-home-rows";

/** 첫 쪽 · "공고 더 보기" 한 번에 붙는 공고 수(확정안 PAGE) */
export const APP_JOBS_PAGE = 12;
/**
 * 더 보기로 갈 수 있는 끝 쪽(손으로 고친 주소가 끝없이 깊은 쪽을 부르지 않게). 본 쪽 수(n)만큼을 앞쪽부터 한 번에 다시 받으므로
 * 낮게 둔다: 12 × 20 = 240건(공고 저장소 한 번 조회 상한 500건 안). 그 뒤는 "더 보려면 조건을 좁혀 보세요"(12/9 리뷰)
 */
export const APP_JOBS_MAX_PAGE = 20;

/**
 * 앱 목록의 정렬. 웹과 같이 쓰는 JobSortOrder 에 앱에만 있는 "near"(가까운 — 휴대폰 지금 위치에서 가까운 순)를 더한다.
 * near 는 공고 저장소 정렬이 아니라 앱 서버가 따로 세운다(app-jobs-near.ts · app-jobs-data.ts loadAppNearJobs). 웹 /jobs 는 near 를 모른다.
 */
export type AppJobSort = JobSortOrder | "near";

/**
 * 정렬 칸(확정안 B_SORTS 추천 · 가까운 · 최신 · 마감). "가까운"은 집 주소 대신 휴대폰의 지금 위치로 잰다(12/9 사용자 합의).
 * 웹에서 온 급여 높은 순(salary_desc)은 칸이 없어 아무 칸도 고르지 않은 채로 그 순서를 지킨다.
 */
export const APP_JOB_SORTS: { id: AppJobSort; label: string }[] = [
  { id: "recommended", label: "추천" },
  { id: "near", label: "가까운" },
  { id: "latest", label: "최신" },
  { id: "deadline", label: "마감" },
];

const SORT_IDS: AppJobSort[] = ["recommended", "near", "latest", "deadline", "salary_desc"];

export interface AppJobsFilter {
  keyword: string;
  /** 실제로 거는 시·도. "" = 전국 */
  region: Region | "";
  /** 시·군·구(시·도를 고른 때만). 웹에서 여럿을 골라 오면 여럿 */
  sgg: string[];
  /** 직종 묶음 key(care_worker 등) 또는 직업진단에서 온 6자리 코드 */
  category: string[];
  work: WorkType | "";
  beginner: boolean;
  closingSoon: boolean;
  direct: boolean;
  pay: SalaryFilterUnit | "";
  payMin?: number;
  sort: AppJobSort;
}

type ParamKey = "keyword" | "region" | "sgg" | "category" | "work" | "beginner" | "closingSoon" | "direct" | "pay" | "payMin" | "sort" | "n";
/** 이 화면이 읽는 주소 쿼리(웹 /jobs 의 searchParams 를 그대로 받을 수 있게 이름만 적는다) */
export type AppJobsSearchParams = Partial<Record<ParamKey, string | string[]>>;

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
const isRegion = (v: string | undefined): v is Region => Boolean(v && Object.hasOwn(REGION_LABELS, v));
const isWorkType = (v: string | undefined): v is WorkType => Boolean(v && Object.hasOwn(WORK_TYPE_LABELS, v));

/**
 * 검색어 다듬기. 공고 검색은 조건에 따라 PostgREST .or() 글 안에 검색어를 그대로 끼우는데(job.supabase-repository applySearchFilters),
 * 거기서 , ( ) " \ 는 문법 글자라 400 이 난다(근무 형태 · 사장님 직접 · 급여를 함께 고른 때). 웹 저장소는 그대로 두고 앱에서 공백으로 바꾼다.
 * 화면 검색 칸도 주소에 적기 전에 같은 함수를 거쳐, 서버가 돌려준 검색어와 칸의 값이 어긋나지 않게 한다.
 */
export function cleanAppJobsKeyword(text: string | undefined): string {
  // 아주 긴 붙여 넣기는 주소 길이 한도에 걸릴 수 있어 50자까지(12/9 리뷰)
  return (text ?? "").replace(/[,()"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50).trim();
}

/** 직종 값으로 받는 것: 아는 묶음 key 또는 워크넷 6자리 숫자 코드(그 밖의 값은 .or() 에 끼우지 않게 버린다) */
export function isAppJobCategoryToken(token: string): boolean {
  return /^\d{6}$/.test(token) || JOB_CATEGORY_GROUPS.some((g) => g.key === token);
}

/** 주소의 n(더 보기로 본 쪽 수). 1 ~ APP_JOBS_MAX_PAGE, 모르는 값은 1 */
export function appJobsPagesOf(sp: AppJobsSearchParams): number {
  const n = Math.floor(Number(one(sp.n)));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, APP_JOBS_MAX_PAGE) : 1;
}

/** "공고 더 보기" 단추를 둘지: 받은 공고가 본 쪽 수를 꽉 채웠고, 남은 공고가 있고, 끝 쪽 전 */
export function appJobsHasMore(count: number, total: number, pages: number): boolean {
  return pages < APP_JOBS_MAX_PAGE && count >= pages * APP_JOBS_PAGE && count < total;
}

/** 주소 → 조건. defaultRegion = 회원 희망 지역(손님 · 미입력은 없음) */
export function resolveAppJobsFilter(sp: AppJobsSearchParams, defaultRegion?: Region | null): AppJobsFilter {
  const regionParam = one(sp.region);
  const region: Region | "" = regionParam === "all" ? "" : isRegion(regionParam) ? regionParam : (defaultRegion ?? "");
  const sggParam = one(sp.sgg);
  const pay = parseSalaryUnit(one(sp.pay));
  const sortParam = one(sp.sort) as AppJobSort | undefined;
  const work = one(sp.work);
  return {
    keyword: cleanAppJobsKeyword(one(sp.keyword)),
    region,
    // 그 시·도의 시·군·구 이름만(손으로 고친 값이 .in() 문법을 깨 400 이 나지 않게, 12/9 리뷰)
    sgg: region && sggParam ? sggParam.split(",").filter((name) => SIGUNGU_BY_REGION[region]?.includes(name)) : [],
    category: parseJobCategories(one(sp.category)).filter(isAppJobCategoryToken),
    work: isWorkType(work) ? work : "",
    beginner: one(sp.beginner) === "1",
    closingSoon: one(sp.closingSoon) === "1",
    direct: one(sp.direct) === "1",
    pay: pay ?? "",
    payMin: parseSalaryAtLeast(pay, one(sp.payMin)),
    sort: sortParam && SORT_IDS.includes(sortParam) ? sortParam : "recommended",
  };
}

/**
 * 조건 → 주소 쿼리(앞 "?" 없이). 웹 검색바(job-filters-form buildParams)와 같은 차례 · 같은 이름.
 * 시·도가 기본(희망 지역)과 같으면 적지 않고, 기본이 있는데 전국이면 region=all. 시·군·구를 골랐으면 시·도를 늘 적는다.
 */
export function appJobsSearch(f: AppJobsFilter, defaultRegion?: Region | null): string {
  const p = new URLSearchParams();
  if (f.keyword) p.set("keyword", f.keyword);
  const base = defaultRegion ?? "";
  if (f.region && (f.region !== base || f.sgg.length > 0)) p.set("region", f.region);
  else if (!f.region && base) p.set("region", "all");
  if (f.region && f.sgg.length) p.set("sgg", f.sgg.join(","));
  if (f.category.length) p.set("category", f.category.join(","));
  if (f.work) p.set("work", f.work);
  if (f.beginner) p.set("beginner", "1");
  if (f.closingSoon) p.set("closingSoon", "1");
  if (f.direct) p.set("direct", "1");
  if (f.pay) {
    p.set("pay", f.pay);
    if (f.payMin !== undefined) p.set("payMin", String(f.payMin));
  }
  if (f.sort !== "recommended") p.set("sort", f.sort);
  return p.toString();
}

/** 조건 → 목록 주소. pages(더 보기로 본 쪽 수)가 2 이상이면 끝에 n 을 붙인다 — 공고를 보고 뒤로 와도 늘린 목록 그대로. 조건이 바뀌면 n 없이 */
export function appJobsHref(f: AppJobsFilter, defaultRegion?: Region | null, pages = 1): string {
  const p = new URLSearchParams(appJobsSearch(f, defaultRegion));
  if (pages > 1) p.set("n", String(Math.min(pages, APP_JOBS_MAX_PAGE)));
  const qs = p.toString();
  return `/jobs${qs ? `?${qs}` : ""}`;
}

/**
 * 조건 판 "처음으로" · 빈 목록 "조건 모두 풀기"(확정안 reset): 동네는 기본(희망 지역 전체, 확정안의 "○○시 전체"),
 * 업무 · 근무 형태 · 더 보기 · (웹에서 온) 급여는 푼다. 검색어 · 정렬을 둘지는 부르는 쪽이 정한다(확정안: 판은 검색어를 두고, 모두 풀기는 지운다).
 */
export function clearedAppJobsFilter(f: AppJobsFilter, defaultRegion: Region | null | undefined, keepKeyword: boolean): AppJobsFilter {
  return {
    keyword: keepKeyword ? f.keyword : "",
    region: defaultRegion ?? "",
    sgg: [],
    category: [],
    work: "",
    beginner: false,
    closingSoon: false,
    direct: false,
    pay: "",
    payMin: undefined,
    sort: f.sort,
  };
}

/** 0건일 때 권하는 "조건 하나 풀기"(12/11 피드백). label 은 단추 글, filter 는 그 조건만 푼 조건(정렬 · 나머지는 그대로) */
export interface AppJobsRelax {
  id: "keyword" | "sgg" | "region" | "category" | "work" | "beginner" | "closingSoon" | "direct" | "pay";
  label: string;
  filter: AppJobsFilter;
}

/**
 * 조건에 맞는 공고가 0건일 때, 조건을 하나씩 푼 경우들(건수는 서버가 센다 — app-jobs.tsx).
 * 동네는 시·군·구 → 시·도 전체 → 전국 차례로 한 걸음만 넓힌다. 직종은 여럿 골라도 한 번에 푼다.
 */
export function appJobsRelaxations(f: AppJobsFilter, codeName?: string): AppJobsRelax[] {
  const out: AppJobsRelax[] = [];
  if (f.keyword) out.push({ id: "keyword", label: `"${f.keyword}" 검색 빼기`, filter: { ...f, keyword: "" } });
  if (f.region && f.sgg.length) out.push({ id: "sgg", label: `${REGION_LABELS[f.region]} 전체로 넓히기`, filter: { ...f, sgg: [] } });
  else if (f.region) out.push({ id: "region", label: "전국으로 넓히기", filter: { ...f, region: "" } });
  if (f.category.length) {
    const name = f.category.length > 1 ? "직종" : appCategoryName(f.category[0], codeName);
    out.push({ id: "category", label: `${name} 빼기`, filter: { ...f, category: [] } });
  }
  if (f.work) out.push({ id: "work", label: `${WORK_TYPE_LABELS[f.work]} 빼기`, filter: { ...f, work: "" } });
  if (f.pay) out.push({ id: "pay", label: `${salaryFilterShortLabel(f.pay, f.payMin)} 빼기`, filter: { ...f, pay: "", payMin: undefined } });
  if (f.beginner) out.push({ id: "beginner", label: "경력 무관 빼기", filter: { ...f, beginner: false } });
  if (f.closingSoon) out.push({ id: "closingSoon", label: "마감 임박 빼기", filter: { ...f, closingSoon: false } });
  if (f.direct) out.push({ id: "direct", label: "사장님 직접 공고 빼기", filter: { ...f, direct: false } });
  return out;
}

/**
 * 앱 홈 "맞는 공고 N건 모두 보기" · 추천 탭 "맞는 공고 더 보기"가 여는 목록(확정안 TodayPick: 희망 직종 + 추천순, 12/9).
 * 희망 직종은 맞춤 추천 후보(job-curation getCandidateJobsForUser)처럼 앞 5개, 아는 묶음 · 6자리 코드만. 지역은 기본(희망 지역)이라 주소에 적지 않는다.
 * 추천순이 목록 기본값이라 주소엔 sort 가 붙지 않는다. 단추 건수는 이 조건으로 센다(countAppJobs) — 열리는 목록과 같은 수.
 */
export function appMatchedJobsFilter(desired: string[] | undefined, defaultRegion?: Region | null): AppJobsFilter {
  const category = [...new Set((desired ?? []).filter(isAppJobCategoryToken))].slice(0, 5);
  return { ...resolveAppJobsFilter({}, defaultRegion), category, sort: "recommended" };
}

/**
 * 직종 key 또는 6자리 코드의 이름. 묶음은 앱 이름(확정안 categories.ts "요양보호" 등, app-job-categories), 앱 칸에 없는 웹 묶음은 웹 이름.
 * 묶음에 없는 코드는 codeName(직업 이름 표에서 찾은 것)을, 그마저 없으면 "선택한 직종"
 */
export function appCategoryName(token: string, codeName?: string): string {
  return appCategoryLabel(token) ?? codeName ?? "선택한 직종";
}

/** 공고의 6자리 직종 코드가 속한 묶음 이름(카드 꼬리표). 조건 판 칩과 같은 앱 이름(확정안 일곱 개), 앱에 없는 묶음은 웹 이름. 어느 묶음에도 없으면 "" */
export function categoryGroupLabel(jobCategory: string | null | undefined): string {
  if (!jobCategory) return "";
  const g = JOB_CATEGORY_GROUPS.find((x) => x.prefixes.some((p) => jobCategory.startsWith(p)));
  return g ? (appCategoryLabel(g.key) ?? g.label) : "";
}

/** 여럿 고른 값은 첫 것 + "외 n"(웹 검색바 알약과 같은 말) */
const firstAndRest = (names: string[]) => (names.length > 1 ? `${names[0]} 외 ${names.length - 1}` : (names[0] ?? ""));

/** 동네 한 말: 전국 · "서울 전체" · "강남구"(확정안: 고르지 않으면 "○○시 전체", 고르면 구 이름) */
export function appRegionLabel(f: Pick<AppJobsFilter, "region" | "sgg">): string {
  if (!f.region) return "전국";
  if (f.sgg.length === 0) return `${REGION_LABELS[f.region]} 전체`;
  return firstAndRest(f.sgg);
}

/**
 * 큰 카드 위 "내 조건" 한 줄(확정안 12/7: 고르지 않은 조건도 "모든 ○○"로 적는다).
 * 확정안의 근무시간(모든 시간)은 운영 공고에 거를 값이 없어 뺀다. 공공 일자리 대신 운영에 있는 경력 무관 · 마감 임박 · 사장님 직접 · 급여.
 */
export function appJobsSummary(f: AppJobsFilter, codeName?: string): string[] {
  return [
    appRegionLabel(f),
    f.category.length ? firstAndRest(f.category.map((c) => appCategoryName(c, codeName))) : "모든 직종",
    f.work ? WORK_TYPE_LABELS[f.work] : "",
    f.beginner ? "경력 무관" : "",
    f.closingSoon ? "마감 임박" : "",
    f.direct ? "사장님 직접 공고" : "",
    f.pay ? salaryFilterShortLabel(f.pay, f.payMin) : "",
  ].filter(Boolean);
}

/** 공고 카드 꼬리표(확정안 JobCard 차례): 근무 형태 · 직종 · 공공 일자리 · 경력 무관 */
export function appJobCardTags(input: { workTypeLabel: string; jobCategory?: string | null; companyName: string; beginner: boolean }): string[] {
  const tags = [
    input.workTypeLabel && input.workTypeLabel !== "-" ? input.workTypeLabel : "",
    categoryGroupLabel(input.jobCategory),
    isPublicEmployer(input.companyName) ? "공공 일자리" : "",
    input.beginner ? "경력 무관" : "",
  ].filter(Boolean);
  return [...new Set(tags)];
}

/** 진단 카드를 넣을 자리(확정안: 3번째 공고 뒤, 공고가 더 적으면 마지막 뒤) */
export function assessCardIndex(count: number): number {
  return Math.min(2, count - 1);
}

/** 직업진단 결과 화면이 공고를 찾을 때 쓰는 말(결과 화면 jobSearchKeyword 와 같은 규칙: 괄호 안이 있으면 그것) */
export function assessJobKeyword(occupationName: string): string {
  return cleanAppJobsKeyword(occupationName.match(/\(([^)]+)\)/)?.[1]?.trim() || occupationName);
}

/** 진단 카드(확정안 AssessCard)가 쓰는 맨 위 추천 직업. category(묶음 key · 6자리 코드)를 걸 수 있으면 그것, 아니면 검색어 */
export interface AppAssessTop {
  name: string;
  category?: string;
  keyword?: string;
  /** 직업진단 결과 화면 */
  resultHref: string;
}

export function appAssessTop(rec: { occupationName: string; jobCategoryCode?: string | null } | undefined, sessionId: string): AppAssessTop | null {
  if (!rec?.occupationName) return null;
  const code = rec.jobCategoryCode ?? "";
  const resultHref = `/assessment/result/${encodeURIComponent(sessionId)}`;
  if (isAppJobCategoryToken(code)) return { name: rec.occupationName, category: code, resultHref };
  const keyword = assessJobKeyword(rec.occupationName);
  return keyword ? { name: rec.occupationName, keyword, resultHref } : null;
}

/** 지금 목록이 이미 그 추천 직업의 공고인지(확정안: 그러면 "직업진단 결과 다시 보기") */
export function isShowingAssessTop(top: AppAssessTop, f: Pick<AppJobsFilter, "keyword" | "category">): boolean {
  if (top.keyword) return f.keyword === top.keyword;
  return f.category.length === 1 && f.category[0] === top.category && !f.keyword;
}

/** "○○ 공고만 보기": 확정안 pick — 직종이면 직종을 걸고 검색어를 지우고, 검색어면 검색어를 걸고 직종을 푼다. 다른 조건은 둔다 */
export function pickAssessTop(top: AppAssessTop, f: AppJobsFilter): AppJobsFilter {
  return top.keyword ? { ...f, keyword: top.keyword, category: [] } : { ...f, keyword: "", category: top.category ? [top.category] : [] };
}
