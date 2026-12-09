import { activityEventLogger } from "@/lib/activity/event-logger";
import { getAssessmentResultRepository, getJobInterestRepository } from "@/lib/repositories";
import type { AssessmentResult, UserJobInterest } from "@/types";

function topN(items: string[], n: number): { key: string; count: number }[] {
  const map = new Map<string, number>();
  for (const item of items) {
    if (!item) continue;
    map.set(item, (map.get(item) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, n);
}

export interface JobAnalyticsSnapshot {
  searchUserCount: number;
  jobViewCount: number;
  bookmarkCount: number;
  applyClickCount: number;
  topSearchKeywords: { key: string; count: number }[];
  topSearchRegions: { key: string; count: number }[];
  topBookmarkedOccupations: { key: string; count: number }[];
  topAppliedOccupations: { key: string; count: number }[];
  assessmentToJobMatchRate: { matched: number; total: number; ratePercent: number };
}

/** 목록을 읽어 세는 이벤트(검색어 · 지역 · 직종 순위용). 조회수처럼 개수만 필요한 것은 countEvents 로 센다. */
const JOB_LIST_EVENT_TYPES = ["job_search_performed", "job_bookmarked", "job_apply_clicked"];

/**
 * 관리자 대시보드(/admin)의 채용공고 조회 카드용. 실제 activity_events / user_job_interests / assessment_results를
 * 집계한다 (analytics.service.ts의 나머지 KPI와 달리 Mock 배열이 아닌 실제 Repository/Logger를 사용).
 *
 * 기간: 전체(쌓인 기록 전부). 예전에는 최근 이벤트 3000건을 올려 걸렀는데 PostgREST 가 1000행에서 잘라
 * "최근 1000건 중"의 숫자가 나왔다(12-09 점검). 이제 횟수는 DB count, 순위는 필요한 종류만 끝까지 읽는다.
 * 직원 · 관리자 · 테스트 계정 기록은 다른 통계와 같이 뺀다(0104).
 */
export async function getJobAnalyticsSnapshot(): Promise<JobAnalyticsSnapshot> {
  const count = (eventType: string) =>
    activityEventLogger.countEvents({ eventTypes: [eventType], excludeNonMembers: true });
  const [jobViewCount, bookmarkCount, applyClickCount, jobEvents] = await Promise.all([
    count("job_detail_viewed"),
    count("job_bookmarked"),
    count("job_apply_clicked"),
    activityEventLogger.findEvents({ eventTypes: JOB_LIST_EVENT_TYPES, excludeNonMembers: true }),
  ]);

  const searchUsers = new Set(
    jobEvents.filter((e) => e.eventType === "job_search_performed").map((e) => e.userId ?? e.anonymousId ?? ""),
  );
  searchUsers.delete("");

  const topSearchKeywords = topN(
    jobEvents
      .filter((e) => e.eventType === "job_search_performed")
      .map((e) => (typeof e.metadata?.searchKeyword === "string" ? e.metadata.searchKeyword.trim() : "")),
    5,
  );
  const topSearchRegions = topN(
    jobEvents
      .filter((e) => e.eventType === "job_search_performed")
      .map((e) => {
        const filter = e.metadata?.filter as Record<string, unknown> | undefined;
        return typeof filter?.region === "string" ? filter.region : "";
      }),
    5,
  );
  const topBookmarkedOccupations = topN(
    jobEvents.filter((e) => e.eventType === "job_bookmarked").map((e) => String(e.metadata?.jobCategory ?? "")),
    5,
  );
  const topAppliedOccupations = topN(
    jobEvents.filter((e) => e.eventType === "job_apply_clicked").map((e) => String(e.metadata?.jobCategory ?? "")),
    5,
  );

  // 직업검사 추천 vs 실제 조회 직업 일치율. 조회 수와 같은 기준: 끝까지 읽고(1000행에서 자르지 않음) 직원 · 테스트 계정은 뺀다.
  const [allResults, allInterests, excludedUserIds] = await Promise.all([
    getAssessmentResultRepository().findAll({ allRows: true }),
    getJobInterestRepository().findAll({ allRows: true }),
    activityEventLogger.listExcludedUserIds(),
  ]);
  const { matched, total } = computeAssessmentToJobMatchRate(allResults, allInterests, new Set(excludedUserIds));

  return {
    searchUserCount: searchUsers.size,
    jobViewCount,
    bookmarkCount,
    applyClickCount,
    topSearchKeywords,
    topSearchRegions,
    topBookmarkedOccupations,
    topAppliedOccupations,
    assessmentToJobMatchRate: {
      matched,
      total,
      ratePercent: total > 0 ? Math.round((matched / total) * 100) : 0,
    },
  };
}

/**
 * 직업검사 추천 vs 실제 조회 직업 일치율: 검사를 완료한 회원 중 최신 결과의 TOP1 추천 직종과
 * 실제 Job Behavior 관심 TOP1 직종(occupationId=jobCategory)이 같은 비율.
 * excludedUserIds(직원 · 관리자 · 테스트 계정)는 분자 · 분모 모두에서 뺀다 — 조회 수 카드(excludeNonMembers)와 같은 기준.
 */
export function computeAssessmentToJobMatchRate(
  results: Pick<AssessmentResult, "userId" | "recommendations" | "completedAt">[],
  interests: Pick<UserJobInterest, "userId" | "source" | "occupationId" | "interestScore">[],
  excludedUserIds: ReadonlySet<string>,
): { matched: number; total: number } {
  const latestResultByUser = new Map<string, { jobCategoryCode: string; completedAt: string }>();
  for (const result of results) {
    if (!result.userId || excludedUserIds.has(result.userId)) continue;
    const top = result.recommendations[0];
    if (!top?.jobCategoryCode) continue;
    const prev = latestResultByUser.get(result.userId);
    if (!prev || result.completedAt > prev.completedAt) {
      latestResultByUser.set(result.userId, { jobCategoryCode: top.jobCategoryCode, completedAt: result.completedAt });
    }
  }

  const topBehaviorByUser = new Map<string, string>();
  const behaviorByUser = new Map<string, { occupationId: string; score: number }[]>();
  for (const interest of interests) {
    if (!interest.userId || interest.source !== "JOB_BEHAVIOR" || excludedUserIds.has(interest.userId)) continue;
    const list = behaviorByUser.get(interest.userId) ?? [];
    list.push({ occupationId: interest.occupationId, score: interest.interestScore });
    behaviorByUser.set(interest.userId, list);
  }
  for (const [userId, list] of behaviorByUser) {
    const top = [...list].sort((a, b) => b.score - a.score)[0];
    if (top) topBehaviorByUser.set(userId, top.occupationId);
  }

  let matched = 0;
  let total = 0;
  for (const [userId, { jobCategoryCode }] of latestResultByUser) {
    const behaviorTop = topBehaviorByUser.get(userId);
    if (!behaviorTop) continue;
    total += 1;
    if (behaviorTop === jobCategoryCode) matched += 1;
  }
  return { matched, total };
}
