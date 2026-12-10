import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { daysLeft, deadlineLabel, shortLocation } from "@/features/jobs/job-card";
import { getCurrentUser } from "@/lib/auth/session";
import {
  APP_JOBS_MAX_PAGE,
  APP_JOBS_PAGE,
  appAssessTop,
  appCategoryName,
  appJobCardTags,
  type AppAssessTop,
  type AppJobsFilter,
} from "@/lib/app-shell/app-jobs-view";
import { cardCategoryKey } from "@/lib/app-shell/app-job-categories";
import { APP_HERE_COOKIE, parseHereCookie, pickFarNearest, pickNearest, type GeoBox, type GeoPoint } from "@/lib/app-shell/app-jobs-near";
import { serverMayUseHere } from "@/lib/consent/location-consent";
import { AI_TEST_ENGINE_VERSION } from "@/lib/assessment/ai-test";
import { splitRecommendationTracks } from "@/features/assessment/recommendation-tracks";
import { hasMatchSignal, toJobMatchSignal } from "@/lib/jobs/job-match-signal";
import { toJobCategoryPatterns } from "@/lib/jobs/job-category-groups";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { withoutBlockedBusinesses } from "@/lib/employer/blocked";
import { getBlockedBusinessIds } from "@/services/employer/blocked-business.service";
import { labelWorkType } from "@/lib/labels";
import {
  findCareerProfileByUserId,
  getAssessmentResultRepository,
  getJobRepository,
  getOccupationRepository,
} from "@/lib/repositories";
import { splitSalary } from "@/lib/salary";
import type { AssessmentResult, CareerProfile, Job, JobSearchFilter, JobSearchResult, Region } from "@/types";
import { readWorkDays, readWorkHours } from "./app-home-rows";

/*
  앱 일자리 목록(확정안 ListFinal)의 서버 읽기. 목록(app-jobs.tsx, 더 보기로 늘린 쪽 수까지 한 번에) · 조건 판 건수(app-jobs-actions.ts)가 같은 조건 읽기를 쓴다.
  검색은 웹 /jobs 의 searchJobs 와 같은 길(페이지 단위, 회원 · 손님 진단 신호로 추천순) — 공고 전체를 읽지 않는다.
  진로 프로필 · 진단 결과는 한 요청 안에서 한 번만 읽는다(React cache). 그래서 searchJobs 를 부르지 않고 같은 고르기를 여기서 한다
  (searchJobs 는 프로필을 또 읽고, 앱 카드에 안 쓰는 적합도까지 센다). 웹 함수는 그대로.
*/

/** 회원 진로 프로필(희망 지역 · 추천순 신호). 한 요청에 한 번 */
const profileOf = cache((userId: string) => findCareerProfileByUserId(userId).catch(() => null));

/** 진단 결과(최근 것이 앞, AI 맞춤 진단 포함). 회원은 userId, 손님은 이 기기의 anonymousId. 한 요청에 한 번 */
const resultsOf = cache(
  (who: "user" | "anon", id: string): Promise<AssessmentResult[]> =>
    getAssessmentResultRepository()
      .findAll({ ...(who === "user" ? { userId: id } : { anonymousId: id }), includeAiTest: true })
      // 손님은 진짜 비회원 진단만: 회원이 로그인한 채 진단해도 그 기기 비회원 번호가 함께 남아, 로그아웃 뒤 같은 기기 손님에게
      // 그 회원의 추천 직업이 보였다(isSessionOwner 의 "비회원 진단 = userId 없음"과 같은 기준, 12/9 리뷰)
      .then((rows) => (who === "anon" ? rows.filter((r) => !r.userId) : rows))
      .catch(() => []),
);

const viewerResults = (viewer: AppJobsViewer): Promise<AssessmentResult[]> =>
  viewer.userId ? resultsOf("user", viewer.userId) : viewer.anonymousId ? resultsOf("anon", viewer.anonymousId) : Promise.resolve([]);

const latestOf = (results: AssessmentResult[]) => [...results].sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1))[0];

/** 공고 카드 한 장에 쓰는 값만(공고 전체를 화면에 넘기지 않는다). 확정안 JobCard */
export interface AppJobRow {
  id: string;
  title: string;
  company: string;
  /** 확정안은 집에서의 거리. 집 위치가 없어 앱 홈처럼 "경기 수원시"까지("가까운" 정렬이면 대신 km) */
  location: string;
  /** "가까운" 정렬일 때만: 휴대폰 지금 위치에서의 거리(km). 카드 윗줄이 "여기서 약 0.9km"가 된다 */
  km?: number;
  tags: string[];
  /** 직종 묶음 key(카드 왼쪽 위 직종 그림, 12/10). 코드가 없으면 제목에서 짐작, 그래도 없으면 null = 서류 가방 */
  category: string | null;
  /** 마감이 3일 안(오늘 포함) — 빨간 "마감 임박" 딱지 */
  soon: boolean;
  /** 올린 지 3일 안 — 초록 "새 공고" 딱지 */
  fresh: boolean;
  typeLabel?: string;
  amount: string;
  /** 근무 요일 "주5일"(원문에서 읽음, 없으면 "") */
  days: string;
  deadline: string;
  urgent: boolean;
  /** 근무 시간 "09:00~18:00"(없으면 "") */
  hours: string;
}

export interface AppJobsViewer {
  userId: string | null;
  anonymousId?: string;
  /** 회원 희망 지역. 지역을 고르지 않았을 때의 기본(웹 /jobs 와 같다) */
  defaultRegion: Region | null;
  /** "가까운" 정렬의 기준: 화면이 쿠키(baro_app_here, app-jobs-near.ts)에 둔 휴대폰 위치. 없거나 틀리거나 회원이 위치 동의를 안 했으면 null */
  here: GeoPoint | null;
}

export async function loadAppJobsViewer(): Promise<AppJobsViewer> {
  const [user, jar] = await Promise.all([getCurrentUser(), cookies()]);
  const profile = user ? await profileOf(user.id) : null;
  return {
    userId: user?.id ?? null,
    anonymousId: jar.get("baro_anonymous_id")?.value,
    defaultRegion: profile?.region ?? null,
    // 위치기반서비스 동의를 철회한(또는 하지 않은) 회원이면 남아 있는 위치 쿠키를 쓰지 않는다(동의 값은 getCurrentUser 가 같은 읽기로 가져옴)
    here: serverMayUseHere({ signedIn: Boolean(user), locationConsentAt: user?.locationConsentAt })
      ? parseHereCookie(jar.get(APP_HERE_COOKIE)?.value)
      : null,
  };
}

function toSearchParams(f: AppJobsFilter, page: number, pageSize: number): JobSearchFilter {
  return {
    keyword: f.keyword || undefined,
    region: f.region || undefined,
    regionSigungus: f.sgg.length ? f.sgg : undefined,
    jobCategoryPatterns: toJobCategoryPatterns(f.category),
    workType: f.work || undefined,
    isBeginnerFriendly: f.beginner ? true : undefined,
    closingWithinDays: f.closingSoon ? 7 : undefined,
    externalSource: f.direct ? EMPLOYER_SOURCE : undefined,
    salaryType: f.pay || undefined,
    salaryAtLeast: f.payMin,
    // "가까운"은 저장소 정렬이 아니다(loadAppNearJobs 가 따로 세운다). 저장소에는 기본 순서로 넘긴다
    sort: f.sort === "near" ? "recommended" : f.sort,
    activeOnly: true,
    page,
    pageSize,
  };
}

/**
 * 추천순의 회원 · 손님 신호. searchJobs 와 같다: 회원은 진로 프로필, 손님은 이 기기의 최근 진단(AI 맞춤 진단 제외 — getAnonymousCareerSignal 과 같은 기준)
 */
async function signalProfile(viewer: AppJobsViewer): Promise<CareerProfile | null> {
  if (viewer.userId) return profileOf(viewer.userId);
  if (!viewer.anonymousId) return null;
  const latest = latestOf((await resultsOf("anon", viewer.anonymousId)).filter((r) => r.engineVersion !== AI_TEST_ENGINE_VERSION));
  if (!latest) return null;
  const now = new Date().toISOString();
  return { id: `anon-signal-${viewer.anonymousId}`, userId: viewer.anonymousId, createdAt: now, updatedAt: now, ...latest.extractedProfile } as CareerProfile;
}

/** searchJobs 와 같은 고르기: 추천순이고 신호가 있으면 회원 점수로 세운 조회(searchRanked), 아니면 보통 조회 */
async function searchAppJobs(params: JobSearchFilter, viewer: AppJobsViewer): Promise<JobSearchResult> {
  const repo = getJobRepository();
  if (params.sort !== "recommended") return repo.search(params);
  const profile = await signalProfile(viewer);
  const signal = profile ? toJobMatchSignal(profile) : null;
  return signal && hasMatchSignal(signal) ? repo.searchRanked(params, signal) : repo.search(params);
}

function toAppJobRow(job: Job): AppJobRow {
  const salary = splitSalary(job);
  const left = daysLeft(job);
  const posted = Date.parse(job.postedAt ?? job.createdAt);
  return {
    category: cardCategoryKey(job.jobCategory, job.title),
    soon: left !== null && left >= 0 && left <= 3,
    fresh: Number.isFinite(posted) && Date.now() - posted >= 0 && Date.now() - posted <= 3 * 86_400_000,
    id: job.id,
    title: job.title,
    company: job.companyName,
    location: shortLocation(job),
    tags: appJobCardTags({
      workTypeLabel: job.workType ? labelWorkType(job.workType) : "",
      jobCategory: job.jobCategory,
      companyName: job.companyName,
      beginner: job.isBeginnerFriendly,
    }),
    typeLabel: salary.typeLabel,
    amount: salary.amount,
    days: readWorkDays(job.workDays),
    deadline: deadlineLabel(left),
    urgent: left !== null && left >= 0 && left <= 7,
    hours: readWorkHours(job.workHours),
  };
}

/**
 * 앞에서부터 pages 쪽(APP_JOBS_PAGE × pages 건)을 한 번에, 그리고 조건에 맞는 전체 건수.
 * 더 보기로 늘린 목록(주소 n)을 공고를 보고 뒤로 와도 그대로 그리려고 쪽을 나눠 받지 않는다.
 */
export async function loadAppJobs(f: AppJobsFilter, viewer: AppJobsViewer, pages: number): Promise<{ rows: AppJobRow[]; total: number }> {
  const size = APP_JOBS_PAGE * Math.min(Math.max(1, Math.floor(pages)), APP_JOBS_MAX_PAGE);
  const [result, blocked] = await Promise.all([searchAppJobs(toSearchParams(f, 1, size), viewer), getBlockedBusinessIds(viewer.userId)]);
  // 회원이 차단한 사장님의 공고는 뺀다(설계 4-2). 건수도 뺀 만큼 줄인다.
  const visible = withoutBlockedBusinesses(result.items, blocked);
  return { rows: visible.map(toAppJobRow), total: Math.max(0, result.total - (result.items.length - visible.length)) };
}

/** "가까운" 정렬에서 반경 안 공고 수와 그 반경(목록 끝 말 · 더 보기 단추가 쓴다) */
export interface AppNearInfo {
  /** 반경 안(좌표가 있는) 맞는 공고 수 */
  count: number;
  radiusKm: number;
  /** 가까운 곳(30km)에 맞는 공고가 없어 더 먼 공고를 보여 주는 중(화면이 그 사정을 한 줄로 알린다) */
  far: boolean;
}

/**
 * "가까운" 정렬(app-jobs-near.ts): 같은 조건에 위치 둘레 네모로 후보(id · 좌표)만 받아 하버사인 거리로 세우고,
 * 앞에서부터 pages 쪽 만큼만 공고를 읽는다. 큰 카드 건수(total)는 다른 정렬과 같은 "조건에 맞는 전체"(좌표 없는 공고 포함).
 */
export async function loadAppNearJobs(
  f: AppJobsFilter,
  here: GeoPoint,
  pages: number,
  /** 보는 회원(차단한 사장님 공고를 뺀다). 손님은 null */
  userId: string | null = null,
): Promise<{ rows: AppJobRow[]; total: number; near: AppNearInfo }> {
  const need = APP_JOBS_PAGE * Math.min(Math.max(1, Math.floor(pages)), APP_JOBS_MAX_PAGE);
  const repo = getJobRepository();
  const params = toSearchParams(f, 1, need);
  const fetchBox = (box: GeoBox, limit: number) => repo.searchPointsInBox(params, box, limit);
  const [nearPick, total] = await Promise.all([pickNearest(here, need, fetchBox), countAppJobs(f)]);
  // 30km 안에 하나도 없으면 빈 화면 대신 더 먼 공고를 가까운 순으로(12/10 피드백). 조건에 맞는 공고가 아예 없으면 찾지 않는다
  const far = nearPick.ranked.length === 0 && total > 0;
  const pick = far ? await pickFarNearest(here, fetchBox) : nearPick;
  const shown = pick.ranked.slice(0, need);
  const [found, blocked] = await Promise.all([repo.findByIds(shown.map((p) => p.id)), getBlockedBusinessIds(userId)]);
  const byId = new Map(withoutBlockedBusinesses(found, blocked).map((job) => [job.id, job]));
  const rows = shown.flatMap((p) => {
    const job = byId.get(p.id);
    return job ? [{ ...toAppJobRow(job), km: p.km }] : [];
  });
  return { rows, total, near: { count: pick.ranked.length, radiusKm: far ? nearPick.radiusKm : pick.radiusKm, far } };
}

/** 조건 판 "공고 N건 보기"의 건수. 행은 한 줄만 받고 DB 가 센 값을 쓴다(회원 점수 정렬은 건수에 상관없어 건너뛴다) */
export async function countAppJobs(f: AppJobsFilter): Promise<number> {
  const { total } = await getJobRepository().search({ ...toSearchParams(f, 1, 1), sort: "latest" });
  return total;
}

/**
 * 일자리 목록의 직업진단 카드(확정안 AssessCard). 진단을 받은 적이 없으면 "none"(진단 받기), 받았으면 최근 결과의 맨 위 추천 직업
 * (결과 화면 "이제 이렇게 해 보세요"와 같은 기준: 지금 지원 가능한 직업 중 첫째, 없으면 첫 추천).
 * 추천 직업이 없으면(공고를 걸 직업이 없음) 카드를 숨기지 않고 확정안처럼 늘 보인다 — 진단 전과 같은 말("어떤 일이 맞을지 모르겠다면 · 직업진단 받기", 12/9).
 * 받은 적이 있는지는 앱 홈 다음 할 일과 같은 기준(AI 맞춤 진단 포함). 손님은 이 기기의 비회원 진단.
 */
export async function loadAppAssess(viewer: AppJobsViewer): Promise<AppAssessTop | "none"> {
  const latest = latestOf(await viewerResults(viewer));
  if (!latest) return "none";
  const recs = latest.recommendations ?? [];
  const top = splitRecommendationTracks(recs).ready[0] ?? recs[0];
  return appAssessTop(top, latest.sessionId) ?? "none";
}

/** 직업진단에서 넘어온 6자리 직종 코드의 이름(묶음 이름이 아닐 때만 찾는다, 웹 /jobs 와 같은 방법) */
export async function loadCategoryCodeName(f: AppJobsFilter): Promise<string | undefined> {
  const first = f.category[0];
  if (!first || appCategoryName(first) !== "선택한 직종") return undefined;
  const all = await getOccupationRepository()
    .findAll()
    .catch(() => []);
  return all.find((o) => o.jobCategoryCode === first)?.name;
}
