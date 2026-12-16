import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { cookies } from "next/headers";
import Link from "next/link";
import { Briefcase, KeyRound, Map as MapIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { compareUserToJobsRequirements } from "@/services/job-requirement-comparison.service";
import { readinessFromComparison } from "@/features/jobs/job-readiness";
import { JobCard } from "@/features/jobs/job-card";
import { GuestGate } from "@/features/jobs/guest-gate";
import { JobFiltersForm } from "@/features/jobs/job-filters-form";
import { JobCurationSection } from "@/features/jobs/job-curation-section";
import { Pagination } from "@/components/common/pagination";
import { getUserJobBookmarkIdsAction } from "@/features/jobs/job-actions";
import { searchJobs, type JobSearchParams } from "@/services/job-search.service";
import { getRecommendedJobsFromAssessment } from "@/services/assessment-job.service";
import { getJobCuration, getPublicJobCuration } from "@/services/job-curation.service";
import { getCurrentUser, requireUser } from "@/lib/auth/session";
import { findCareerProfileByUserId, getOccupationRepository } from "@/lib/repositories";
import type { JobSortOrder, Region } from "@/types";
import { parseJobCategories, toJobCategoryPatterns } from "@/lib/jobs/job-category-groups";
import { parseSalaryAtLeast, parseSalaryUnit } from "@/lib/jobs/salary-filter";
import { objectParticle } from "@/lib/utils/korean";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { listHiddenEmployerJobs } from "@/services/employer/employer-job.service";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppJobs } from "@/features/app-ui/app-jobs";

export const metadata: Metadata = pageMetadata({
  title: "중장년 일자리 찾기 · 채용공고 | 한평생 바로취업",
  description: "중장년을 위한 일자리 찾기. 전국 채용공고를 지역 · 직종 · 급여별로 찾아보고, 신입도 지원할 수 있는 공고와 마감이 가까운 공고를 골라보세요.",
  path: "/jobs",
});

/** 넓은 화면 3장 · 중간 2장 줄이 마지막 줄까지 꽉 차게 2와 3의 배수로 둔다. */
const PAGE_SIZE = 24;
/** "자격 따면 열리는" 섹션을 전체 공고 몇 개 뒤에 끼울지. */
const INTERLEAVE_AFTER = 6;

interface JobsPageSearchParams {
  keyword?: string;
  region?: string;
  /** 시·군·구. 지역 필터에서 시·도까지만 고르면 비어 있다. */
  sgg?: string;
  category?: string;
  beginner?: string;
  closingSoon?: string;
  /** "1" 이면 사장님이 직접 올린 공고만. */
  direct?: string;
  /** 급여 받는 방식(monthly · hourly · daily · annual)과 그 최소 금액(원). lib/jobs/salary-filter. */
  pay?: string;
  payMin?: string;
  sort?: string;
  page?: string;
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<JobsPageSearchParams>;
}) {
  const sp = await searchParams;
  /*
    앱(12/9 5차): 확정안 일자리 목록(features/app-ui/app-jobs.tsx). 손님도 보고(GuestGate · 2쪽 로그인 없음), 쪽 번호 대신 "공고 더 보기".
    웹 · 모바일웹은 아래 그대로.
  */
  if (await isAppRequest()) return <AppJobs sp={sp} />;
  // 로그인 화면으로 보낼 때 보던 조건 그대로 돌아오도록 쿼리까지 next에 싣는다.
  const query = new URLSearchParams(
    Object.entries(sp).filter(([, v]) => typeof v === "string" && v !== "") as [string, string][],
  ).toString();
  const nextPath = `/jobs${query ? `?${query}` : ""}`;

  const page = Math.max(1, Number(sp.page) || 1);

  /*
    첫 쪽은 로그인 없이 보여준다 - 어떤 공고가 있는지 못 보면 가입할 이유도 생기지 않는다.
    두 번째 쪽부터는 로그인을 요구한다. 회원용 값(맞춤 정렬·찜·자격 배지·큐레이션)은
    로그인한 경우에만 얹는다.
  */
  const user = page > 1 ? await requireUser(nextPath) : await getCurrentUser();

  const anonymousId = (await cookies()).get("baro_anonymous_id")?.value;

  /*
    전체 목록은 회원 조건을 안 보고 7만 건을 그대로 늘어놓아, 서울 희망인 회원에게 안성·부산 공고가 첫 줄에 왔다.
    지역을 고르지 않았으면 취업 프로필의 희망지역을 기본으로 건다. 회원이 "지역 전체"를 고르면
    검색바가 region=all 을 실어 보내 기본값을 되살리지 않는다 (job-filters-form.buildParams).
  */
  const careerProfile = user ? await findCareerProfileByUserId(user.id).catch(() => null) : null;
  const region: Region | undefined =
    sp.region === "all" ? undefined : ((sp.region as Region | undefined) ?? careerProfile?.region);

  const salaryType = parseSalaryUnit(sp.pay);
  const salaryAtLeast = parseSalaryAtLeast(salaryType, sp.payMin);

  const filter: JobSearchParams = {
    keyword: sp.keyword,
    region,
    /* 여러 구를 고르면 쉼표로 이어 온다. 시·군·구 이름에는 쉼표가 없다. */
    regionSigungus: sp.sgg ? sp.sgg.split(",").filter(Boolean) : undefined,
    /* 직종은 여러 개를 쉼표로 이어 온다. 묶음 이름은 코드 앞자리로, 6자리 코드는 그대로 쓴다. */
    jobCategoryPatterns: toJobCategoryPatterns(parseJobCategories(sp.category)),
    isBeginnerFriendly: sp.beginner === "1" ? true : undefined,
    closingWithinDays: sp.closingSoon === "1" ? 7 : undefined,
    externalSource: sp.direct === "1" ? EMPLOYER_SOURCE : undefined,
    salaryType,
    salaryAtLeast,
    sort: (sp.sort as JobSortOrder | undefined) ?? "recommended",
    activeOnly: true,
    page,
    pageSize: PAGE_SIZE,
    /* userId 가 빠져 있어 로그인 회원도 프로필 없는 셈으로 검색됐다 - 추천순이 회원 점수를 한 번도 안 탔던 이유. */
    userId: user?.id,
    anonymousId,
  };

  const [result, recommendation, bookmarkedIds, initialCuration] = await Promise.all([
    searchJobs(filter),
    user ? getRecommendedJobsFromAssessment({ userId: user.id, anonymousId }) : null,
    getUserJobBookmarkIdsAction(),
    // 큐레이션 섹션의 첫 화면에 뜨는 탭 (JobCurationSection 의 INITIAL_TAB 과 짝을 맞춰야 한다).
    // 비로그인에게도 띠는 보여준다 - 회원 조건이 필요 없는 신규 탭으로 연다.
    user ? getJobCuration(user.id, "matched") : getPublicJobCuration("new"),
  ]);
  const currentUser = user;
  const isAuthenticated = Boolean(currentUser);
  /*
    숨긴 사장님 공고는 게시 중이 아니라 목록에 아무에게도 안 나온다. 테스트 계정(관리자가 회원 상세에서 켜는 profiles.is_test)은
    시험 공고를 찾을 수 있게 첫 쪽 맨 위에 따로 묶어 보인다. 검색 · 거르기와 상관없이 최근 것부터.
  */
  const isTestAccount =
    page === 1 && currentUser ? Boolean((await getProfileRepository().findById(currentUser.id).catch(() => null))?.isTestAccount) : false;
  const hiddenForTester = isTestAccount ? await listHiddenEmployerJobs().catch(() => []) : [];

  /*
   * 직업진단 결과에서 넘어오는 직종 코드는 검색바의 직종 목록에 없다.
   * 이름을 찾아 넘겨야 필터가 걸린 것을 버튼에서 알아볼 수 있다.
   */
  const firstCategory = parseJobCategories(sp.category)[0];
  const jobCategoryLabel = firstCategory
    ? (await getOccupationRepository().findAll()).find((o) => o.jobCategoryCode === firstCategory)?.name
    : undefined;
  /*
    자격 배지용 요건 비교.
    공고 원문에서 필수 요건을 뽑아 회원 준비 상태와 맞춰본다. 요건 사전이 필요해
    카드 안에서는 못 만들고, 여기서 이 페이지에 그릴 공고만 한 번에 계산해 넘긴다.
  */
  const badgeJobs = [...result.items, ...(recommendation?.preparation?.jobs ?? [])];
  const readinessMap = currentUser
    ? new Map(
        [...(await compareUserToJobsRequirements(currentUser.id, badgeJobs))].map(([jobId, items]) => [
          jobId,
          readinessFromComparison(items),
        ]),
      )
    : new Map();
  const bookmarkedSet = new Set(bookmarkedIds);

  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const buildPageHref = (targetPage: number) => {
    const params = new URLSearchParams();
    if (sp.keyword) params.set("keyword", sp.keyword);
    if (sp.region) params.set("region", sp.region);
    if (sp.sgg) params.set("sgg", sp.sgg);
    if (sp.category) params.set("category", sp.category);
    if (sp.beginner) params.set("beginner", sp.beginner);
    if (sp.closingSoon) params.set("closingSoon", sp.closingSoon);
    if (sp.direct) params.set("direct", sp.direct);
    if (sp.pay) params.set("pay", sp.pay);
    if (sp.payMin) params.set("payMin", sp.payMin);
    if (sp.sort) params.set("sort", sp.sort);
    if (targetPage > 1) params.set("page", String(targetPage));
    const qs = params.toString();
    return `/jobs${qs ? `?${qs}` : ""}`;
  };

  const mapParams = new URLSearchParams();
  // 급여(pay · payMin)는 지도에 걸리지 않지만 함께 넘겨, 지도가 그렇다고 알리고 "목록"으로 돌아올 때 되살린다.
  for (const k of ["keyword", "region", "sgg", "category", "beginner", "closingSoon", "direct", "pay", "payMin"] as const) {
    if (sp[k]) mapParams.set(k, sp[k]!);
  }
  mapParams.set("from", "list"); // 지도 "목록" 단추가 뒤로 가기로 돌아오게(지도는 첫 주소 갱신 때 이 표시를 지운다).
  const mapHref = `/jobs/map?${mapParams}`;

  return (
    /*
      비로그인은 첫 화면을 둘러볼 수 있지만, 공고를 열거나 조건을 바꾸는 순간 회원이 되어야 한다.
      바로 로그인 화면으로 밀지 않고 가입 안내 창을 띄운다 - 보던 것이 사라지면 대부분 떠난다.
    */
    <GuestGate active={!isAuthenticated}>
    <div className="draft3-theme page-gray">
    {/* 화면 머리(위치 · 제목 · 추천)와 회색 바탕 판(검색창 · 조건 줄 → 목록)은 JobFiltersForm 이 그린다. */}

      <JobFiltersForm
        initial={{
          keyword: sp.keyword,
          region,
          regionSigungus: sp.sgg ? sp.sgg.split(",").filter(Boolean) : undefined,
          jobCategories: parseJobCategories(sp.category),
          isBeginnerFriendly: sp.beginner === "1",
          closingSoon: sp.closingSoon === "1",
          directOnly: sp.direct === "1",
          salaryType,
          salaryAtLeast,
          sort: (sp.sort as JobSortOrder | undefined) ?? "recommended",
        }}
        jobCategoryLabel={jobCategoryLabel}
        profileRegion={careerProfile?.region}
        mapHref={mapHref}
        /* 건수를 정렬 줄 왼쪽에 둔다 - 같은 목록을 다루는 정보라 한 줄로 읽히게. */
        summary={
          <div className="flex items-center gap-3">
            <h2 className="text-title-3 font-bold text-slate-900">
              전체 공고 <span className="ml-1">{result.total.toLocaleString()}</span>
              <span className="ml-0.5 text-body-1 font-medium text-slate-600">건</span>
            </h2>
            {/* 같은 조건 그대로 지도로(지우님 확정안 12/4). 휴대폰은 검색바 아래 "지도" 칸이 대신한다. 지도는 보이는 네모가 지역을 대신하고, 처음 자리만 고른 지역으로 잡는다. */}
            <Link
              href={mapHref}
              className="hidden h-9 shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-body-3 font-semibold text-slate-800 sm:flex"
            >
              <MapIcon className="size-4 text-baro-blue" aria-hidden />
              지도로 보기
            </Link>
          </div>
        }
        /* 검사 기반 "맞춤 공고"는 큐레이션의 맞춤 추천 탭이 담당한다 - job-curation.service. */
        curation={
          <JobCurationSection
            initialActive={initialCuration}
            bookmarkedIds={bookmarkedIds}
            isAuthenticated={isAuthenticated}
          />
        }
      >
      <div className="mt-2">
        {hiddenForTester.length > 0 && (
          <div className="mt-4 rounded-card bg-amber-50 p-5 sm:p-6">
            <h2 className="text-body-1 font-semibold text-slate-900">
              숨긴 사장님 공고 <span className="text-amber-700">{hiddenForTester.length}</span>
            </h2>
            <p className="mt-1 text-body-3 font-medium break-keep text-slate-600">
              테스트 계정에만 보여요. 일반 회원에게는 목록 · 상세 모두 안 보여요.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {hiddenForTester.map((job) => (
                <JobCard
                  key={`hidden-${job.id}`}
                  job={job}
                  showTags={false}
                  isAuthenticated={isAuthenticated}
                  isBookmarked={bookmarkedSet.has(job.id)}
                />
              ))}
            </div>
          </div>
        )}
        {result.items.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="조건에 맞는 채용공고가 없어요"
            description="검색어나 필터 조건을 조정해서 다시 확인해보세요."
            className="mt-4 rounded-card border-0 bg-white"
          />
        ) : (
          <>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.slice(0, INTERLEAVE_AFTER).map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  showTags={false}
                  isAuthenticated={isAuthenticated}
                  isBookmarked={bookmarkedSet.has(job.id)}
                  readiness={readinessMap.get(job.id)}
                />
              ))}
            </div>

            {/*
              진단 준비 트랙("자격 따면 열리는") 섹션은 목록 사이에 끼운다.
              맨 위에 두면 검색 결과가 밀리고, 맨 아래면 아무도 못 본다.
              페이지를 넘길 때마다 또 나오면 광고처럼 읽혀 첫 페이지에만 둔다.
            */}
            {page === 1 && recommendation?.preparation && recommendation.preparation.jobs.length > 0 && (
              <div className="mt-6 rounded-card bg-atomic-blue-50 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <KeyRound className="size-5 text-atomic-blue-600" />
                  <h2 className="text-body-1 font-semibold text-slate-900">
                    자격 따면 열리는 &ldquo;{recommendation.preparation.occupationName}&rdquo; 공고
                  </h2>
                </div>
                <p className="mt-1 text-body-3 font-medium break-keep text-slate-600">
                  진단에서 성향이 잘 맞았던 직업이에요.
                  {recommendation.preparation.missingQualifications?.length
                    ? ` ${recommendation.preparation.missingQualifications.join(", ")}${objectParticle(recommendation.preparation.missingQualifications.at(-1) ?? "")} 취득하면 지원할 수 있어요.`
                    : ""}
                </p>
                {/*
                  아래위 목록과 같은 카드(JobCard) · 같은 칸 수로 둔다. 촘촘한 한 줄짜리로 두면 같은 공고인데 모양이 달라 따로 놀았다.
                  공고는 최대 4건: 넓은 화면(3칸)과 휴대폰(1칸)은 3장, 중간 화면(2칸)은 4장을 보여 줄이 비지 않는다.
                */}
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 max-sm:[&>*:nth-child(n+4)]:hidden lg:[&>*:nth-child(n+4)]:hidden">
                  {recommendation.preparation.jobs.map((job) => (
                    <JobCard
                      key={`prep-${job.id}`}
                      job={job}
                      showTags={false}
                      isAuthenticated={isAuthenticated}
                      isBookmarked={bookmarkedSet.has(job.id)}
                      readiness={readinessMap.get(job.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {result.items.length > INTERLEAVE_AFTER && (
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {result.items.slice(INTERLEAVE_AFTER).map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    showTags={false}
                    isAuthenticated={isAuthenticated}
                    isBookmarked={bookmarkedSet.has(job.id)}
                    readiness={readinessMap.get(job.id)}
                    />
                ))}
              </div>
            )}

            <Pagination page={page} totalPages={totalPages} buildHref={buildPageHref} className="mt-8" />
          </>
        )}
      </div>
      </JobFiltersForm>
    </div>
    </GuestGate>
  );
}
