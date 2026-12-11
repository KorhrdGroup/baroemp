import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APP_JOB_SORTS,
  APP_JOBS_MAX_PAGE,
  appAssessTop,
  appCategoryName,
  appJobsHasMore,
  appJobsPagesOf,
  assessJobKeyword,
  cleanAppJobsKeyword,
  isAppJobCategoryToken,
  isShowingAssessTop,
  pickAssessTop,
  appJobCardTags,
  appJobsHref,
  appJobsSearch,
  appJobsSummary,
  appRegionLabel,
  assessCardIndex,
  categoryGroupLabel,
  clearedAppJobsFilter,
  appMatchedJobsFilter,
  appJobsRelaxations,
  resolveAppJobsFilter,
} from "./app-jobs-view";

test("주소 → 조건: 아무것도 없으면 희망 지역 · 추천순", () => {
  const f = resolveAppJobsFilter({}, "seoul");
  assert.equal(f.region, "seoul");
  assert.deepEqual(f.sgg, []);
  assert.equal(f.sort, "recommended");
  assert.equal(f.keyword, "");
  assert.equal(resolveAppJobsFilter({}, null).region, "");
});

test("주소 → 조건: region=all 은 전국, 모르는 값은 버린다", () => {
  assert.equal(resolveAppJobsFilter({ region: "all" }, "seoul").region, "");
  const f = resolveAppJobsFilter({ region: "mars", sort: "toString", work: "boss", pay: "weekly", payMin: "1" }, null);
  assert.equal(f.region, "");
  assert.equal(f.sort, "recommended");
  assert.equal(f.work, "");
  assert.equal(f.pay, "");
  assert.equal(f.payMin, undefined);
});

test("주소 → 조건: 홈 더 보기 · 웹 검색바 주소를 그대로 읽는다", () => {
  const f = resolveAppJobsFilter(
    { keyword: " 요양 ", region: "gyeonggi", sgg: "수원시 영통구,화성시", category: "care_worker,550102", beginner: "1", closingSoon: "1", sort: "deadline" },
    "seoul",
  );
  assert.equal(f.keyword, "요양");
  assert.equal(f.region, "gyeonggi");
  assert.deepEqual(f.sgg, ["수원시 영통구", "화성시"]);
  assert.deepEqual(f.category, ["care_worker", "550102"]);
  assert.equal(f.beginner, true);
  assert.equal(f.closingSoon, true);
  assert.equal(f.sort, "deadline");
});

test("시·군·구는 시·도가 있을 때만", () => {
  assert.deepEqual(resolveAppJobsFilter({ region: "all", sgg: "강남구" }, null).sgg, []);
  assert.deepEqual(resolveAppJobsFilter({ sgg: "강남구" }, "seoul").sgg, ["강남구"]);
});

test("조건 → 주소: 기본 지역은 적지 않고, 기본이 있는데 전국이면 region=all", () => {
  const base = resolveAppJobsFilter({}, "seoul");
  assert.equal(appJobsHref(base, "seoul"), "/jobs");
  assert.equal(appJobsSearch({ ...base, region: "" }, "seoul"), "region=all");
  assert.equal(appJobsSearch({ ...base, region: "" }, null), "");
  assert.equal(appJobsSearch({ ...base, region: "busan" }, "seoul"), "region=busan");
  assert.equal(appJobsSearch({ ...base, sgg: ["강남구"] }, "seoul"), "region=seoul&sgg=%EA%B0%95%EB%82%A8%EA%B5%AC");
});

test("조건 → 주소 → 조건이 그대로 돌아온다", () => {
  const sp = { keyword: "경비", region: "gyeonggi", sgg: "화성시", category: "security", work: "part_time", direct: "1", pay: "monthly", payMin: "2500000", sort: "latest" };
  const f = resolveAppJobsFilter(sp, "seoul");
  const back = resolveAppJobsFilter(Object.fromEntries(new URLSearchParams(appJobsSearch(f, "seoul"))), "seoul");
  assert.deepEqual(back, f);
});

test("처음으로 · 모두 풀기: 동네는 희망 지역 전체, 정렬은 둔다", () => {
  const f = resolveAppJobsFilter({ keyword: "요양", region: "busan", sgg: "해운대구", category: "cook", beginner: "1", pay: "hourly", sort: "latest" }, "seoul");
  const keep = clearedAppJobsFilter(f, "seoul", true);
  assert.equal(appJobsSearch(keep, "seoul"), "keyword=%EC%9A%94%EC%96%91&sort=latest");
  assert.equal(appJobsSearch(clearedAppJobsFilter(f, "seoul", false), "seoul"), "sort=latest");
});

test("내 조건 한 줄: 고르지 않은 직종은 '모든 직종', 근무시간은 없다", () => {
  assert.deepEqual(appJobsSummary(resolveAppJobsFilter({}, null)), ["전국", "모든 직종"]);
  assert.deepEqual(appJobsSummary(resolveAppJobsFilter({}, "seoul")), ["서울 전체", "모든 직종"]);
  assert.deepEqual(
    appJobsSummary(resolveAppJobsFilter({ region: "gyeonggi", sgg: "수원시 영통구", category: "care_worker", work: "part_time", beginner: "1", closingSoon: "1" }, null)),
    ["수원시 영통구", "요양보호", "파트타임", "경력 무관", "마감 임박"],
  );
  assert.deepEqual(appJobsSummary(resolveAppJobsFilter({ category: "550102" }, null), "요양보호사(재가)"), ["전국", "요양보호사(재가)"]);
});

test("동네 이름: 여럿이면 첫 것 외 n", () => {
  assert.equal(appRegionLabel({ region: "seoul", sgg: ["강남구", "서초구", "송파구"] }), "강남구 외 2");
});

test("직종 이름 · 카드 꼬리표", () => {
  assert.equal(appCategoryName("cook"), "조리·주방");
  assert.equal(appCategoryName("999999"), "선택한 직종");
  // 앱 이름(확정안 categories.ts). 앱 칸에 없는 웹 묶음은 웹 이름
  assert.equal(appCategoryName("care_worker"), "요양보호");
  assert.equal(appCategoryName("social_worker"), "사회복지사");
  // 카드 꼬리표도 칩과 같은 앱 이름(확정안 parts.tsx JobCard 의 categoryLabel)
  assert.equal(categoryGroupLabel("550102"), "요양보호");
  assert.equal(categoryGroupLabel("999999"), "");
  assert.equal(categoryGroupLabel(null), "");
  assert.deepEqual(appJobCardTags({ workTypeLabel: "파트타임", jobCategory: "550102", companyName: "수원시청", beginner: true }), [
    "파트타임",
    "요양보호",
    "공공 일자리",
    "경력 무관",
  ]);
  assert.deepEqual(appJobCardTags({ workTypeLabel: "-", jobCategory: "", companyName: "가나다", beginner: false }), []);
});

test("진단 카드 자리: 3번째 뒤, 적으면 마지막 뒤", () => {
  assert.equal(assessCardIndex(12), 2);
  assert.equal(assessCardIndex(2), 1);
  assert.equal(assessCardIndex(1), 0);
});

test("검색어: PostgREST .or() 문법 글자(, ( ) \" \\)는 공백으로 바꾸고 공백을 정리한다", () => {
  assert.equal(cleanAppJobsKeyword("요양,주간"), "요양 주간");
  assert.equal(cleanAppJobsKeyword(' (주)바로 "경비"\\ '), "주 바로 경비");
  assert.equal(cleanAppJobsKeyword(",,()"), "");
  assert.equal(cleanAppJobsKeyword(undefined), "");
  assert.equal(resolveAppJobsFilter({ keyword: "요양보호사,(주간)" }, null).keyword, "요양보호사 주간");
  // 다듬은 값이 주소를 한 바퀴 돌아도 그대로
  const f = resolveAppJobsFilter({ keyword: "a,b" }, null);
  assert.equal(resolveAppJobsFilter(Object.fromEntries(new URLSearchParams(appJobsSearch(f, null))), null).keyword, "a b");
});

test("직종: 묶음 key 와 6자리 숫자 코드만 받는다", () => {
  assert.equal(isAppJobCategoryToken("care_worker"), true);
  assert.equal(isAppJobCategoryToken("550102"), true);
  assert.equal(isAppJobCategoryToken("5501"), false);
  assert.equal(isAppJobCategoryToken("hospital_companion"), false);
  assert.equal(isAppJobCategoryToken("1,job_category.not.is.null"), false);
  assert.deepEqual(
    resolveAppJobsFilter({ category: "care_worker,550102,x)y,hospital_companion,12345a" }, null).category,
    ["care_worker", "550102"],
  );
});

test("본 쪽 수(n): 1 ~ 끝 쪽, 주소에는 2쪽부터 적는다", () => {
  assert.equal(appJobsPagesOf({}), 1);
  assert.equal(appJobsPagesOf({ n: "4" }), 4);
  assert.equal(appJobsPagesOf({ n: "0" }), 1);
  assert.equal(appJobsPagesOf({ n: "abc" }), 1);
  assert.equal(appJobsPagesOf({ n: "999" }), APP_JOBS_MAX_PAGE);
  const f = resolveAppJobsFilter({ sort: "latest" }, null);
  assert.equal(appJobsHref(f, null, 1), "/jobs?sort=latest");
  assert.equal(appJobsHref(f, null, 4), "/jobs?sort=latest&n=4");
  assert.equal(appJobsHref(resolveAppJobsFilter({}, null), null, 2), "/jobs?n=2");
  // 조건(주소 열쇠)에는 n 이 들어가지 않는다
  assert.equal(appJobsSearch(resolveAppJobsFilter({ sort: "latest", n: "4" }, null), null), "sort=latest");
});

test("더 보기 단추: 쪽을 꽉 채웠고 남은 공고가 있고 끝 쪽 전일 때만", () => {
  assert.equal(appJobsHasMore(12, 100, 1), true);
  assert.equal(appJobsHasMore(48, 100, 4), true);
  assert.equal(appJobsHasMore(100, 100, 9), false);
  assert.equal(appJobsHasMore(7, 100, 1), false);
  assert.equal(appJobsHasMore(APP_JOBS_MAX_PAGE * 12, 10_000, APP_JOBS_MAX_PAGE), false);
  assert.equal(appJobsHasMore((APP_JOBS_MAX_PAGE - 1) * 12, 10_000, APP_JOBS_MAX_PAGE - 1), true);
});

test("진단 카드: 맨 위 추천 직업 — 직종을 걸 수 있으면 직종, 아니면 결과 화면과 같은 검색어", () => {
  assert.deepEqual(appAssessTop({ occupationName: "요양보호사", jobCategoryCode: "550102" }, "s1"), {
    name: "요양보호사",
    category: "550102",
    resultHref: "/assessment/result/s1",
  });
  assert.deepEqual(appAssessTop({ occupationName: "미화", jobCategoryCode: "facility_cleaning" }, "s1")?.category, "facility_cleaning");
  assert.deepEqual(appAssessTop({ occupationName: "병원동행매니저", jobCategoryCode: "hospital_companion" }, "s1"), {
    name: "병원동행매니저",
    keyword: "병원동행매니저",
    resultHref: "/assessment/result/s1",
  });
  assert.equal(appAssessTop({ occupationName: "돌봄(재가돌봄)" }, "s1")?.keyword, "재가돌봄");
  assert.equal(assessJobKeyword("서비스직(매장관리)"), "매장관리");
  assert.equal(appAssessTop(undefined, "s1"), null);
});

test("진단 카드: 공고만 보기 → 이미 보고 있으면 결과 다시 보기", () => {
  const base = resolveAppJobsFilter({ keyword: "경비", category: "cook", beginner: "1", sort: "latest" }, null);
  const byCode = appAssessTop({ occupationName: "요양보호사", jobCategoryCode: "550102" }, "s")!;
  assert.equal(isShowingAssessTop(byCode, base), false);
  const picked = pickAssessTop(byCode, base);
  assert.deepEqual([picked.keyword, picked.category, picked.beginner, picked.sort], ["", ["550102"], true, "latest"]);
  assert.equal(isShowingAssessTop(byCode, picked), true);
  assert.equal(isShowingAssessTop(byCode, { ...picked, keyword: "주간" }), false);

  const byWord = appAssessTop({ occupationName: "병원동행매니저", jobCategoryCode: null }, "s")!;
  const picked2 = pickAssessTop(byWord, base);
  assert.deepEqual([picked2.keyword, picked2.category], ["병원동행매니저", []]);
  assert.equal(isShowingAssessTop(byWord, picked2), true);
});

test("홈 맞는 공고 목록: 희망 직종(아는 것만 · 앞 5개) + 추천순, 지역은 기본이라 주소에 없다", () => {
  const f = appMatchedJobsFilter(["care_worker", "nope", "550102", "care_worker", "cook", "security", "office_admin", "childcare"], "gyeonggi");
  assert.deepEqual(f.category, ["care_worker", "550102", "cook", "security", "office_admin"]);
  assert.equal(f.sort, "recommended");
  assert.equal(f.region, "gyeonggi");
  assert.equal(appJobsHref(f, "gyeonggi"), "/jobs?category=care_worker%2C550102%2Ccook%2Csecurity%2Coffice_admin");
  assert.equal(appJobsHref(appMatchedJobsFilter(undefined, null), null), "/jobs");
});

test("정렬 칸: 추천 · 가까운 · 최신 · 마감, near 는 주소를 오가도 그대로(좌표는 주소에 없다)", () => {
  assert.deepEqual(
    APP_JOB_SORTS.map((o) => o.label),
    ["추천", "가까운", "최신", "마감"],
  );
  const f = resolveAppJobsFilter({ sort: "near", region: "gyeonggi" }, null);
  assert.equal(f.sort, "near");
  const qs = appJobsSearch(f, null);
  assert.equal(qs, "region=gyeonggi&sort=near");
  assert.doesNotMatch(qs, /lat|lng|\d+\.\d+/);
  assert.deepEqual(resolveAppJobsFilter(Object.fromEntries(new URLSearchParams(qs)), null), f);
  // 처음으로 · 모두 풀기는 정렬을 둔다
  assert.equal(clearedAppJobsFilter(f, null, false).sort, "near");
  // 모르는 정렬은 추천
  assert.equal(resolveAppJobsFilter({ sort: "nearby" }, null).sort, "recommended");
});

test("0건일 때 조건 하나 풀기: 고른 조건마다 하나씩, 동네는 한 걸음만 넓힌다", () => {
  const f = resolveAppJobsFilter({ keyword: "요양", region: "gyeonggi", sgg: "수원시 영통구", category: "care_worker", work: "freelance", beginner: "1", sort: "deadline" }, null);
  const r = appJobsRelaxations(f);
  assert.deepEqual(r.map((x) => x.label), ['"요양" 검색 빼기', "경기 전체로 넓히기", "요양보호 빼기", "프리랜서 빼기", "경력 무관 빼기"]);
  assert.deepEqual(r.find((x) => x.id === "sgg")!.filter.sgg, []);
  assert.equal(r.find((x) => x.id === "work")!.filter.work, "");
  // 나머지 조건 · 정렬은 그대로
  assert.ok(r.every((x) => x.filter.sort === "deadline"));
  assert.equal(r.find((x) => x.id === "work")!.filter.category[0], "care_worker");
  assert.deepEqual(appJobsRelaxations(resolveAppJobsFilter({ region: "seoul" }, null)).map((x) => x.label), ["전국으로 넓히기"]);
  assert.deepEqual(appJobsRelaxations(resolveAppJobsFilter({}, null)), []);
});
