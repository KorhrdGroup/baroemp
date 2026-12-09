import { activityEventLogger } from "@/lib/activity/event-logger";
import { getLeadRepository, getSupportAssessmentSessionRepository } from "@/lib/repositories";
import { labelAgeGroup, labelRegion } from "@/lib/labels";
import type { SupportAssessmentSession } from "@/types";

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

export interface SupportAnalyticsSnapshot {
  searchStartedCount: number;
  searchCompletedCount: number;
  completionRatePercent: number;
  viewCount: number;
  bookmarkCount: number;
  applyClickCount: number;
  topCategories: { key: string; count: number }[];
  topPrograms: { key: string; count: number }[];
  topAgeGroups: { key: string; count: number }[];
  topRegions: { key: string; count: number }[];
  trainingInterestCount: number;
  avgLeadScoreOfCompletedUsers: number;
}

/** 목록을 읽어 세는 이벤트(분야 · 지원사업 순위용). 횟수만 필요한 것은 countEvents 로 센다. */
const SUPPORT_LIST_EVENT_TYPES = ["support_viewed", "support_match_viewed"];

/**
 * 관리자 대시보드(/admin)의 지원금 조회 수 카드용.
 * job-analytics.service.ts와 동일한 철학: Mock 배열이 아닌 실제 activity_events /
 * support_assessment_sessions / leads를 집계한다.
 *
 * 기간: 전체. 예전에는 최근 이벤트 3000건을 올려 걸렀는데 PostgREST 가 1000행에서 잘라
 * (게다가 support_match_viewed 가 그 대부분을 차지해) 조회 수가 실제보다 적게 나왔다(12-09 점검).
 * 이제 횟수는 DB count 로, 순위는 필요한 종류만 끝까지 읽는다. 직원 · 테스트 계정 기록은 뺀다(0104).
 */
export async function getSupportAnalyticsSnapshot(): Promise<SupportAnalyticsSnapshot> {
  const count = (eventType: string) =>
    activityEventLogger.countEvents({ eventTypes: [eventType], excludeNonMembers: true });
  const [
    searchStartedCount,
    searchCompletedCount,
    viewCount,
    bookmarkCount,
    applyClickCount,
    supportEvents,
    completedSessions,
    leadScores,
    excludedUserIds,
  ] = await Promise.all([
    count("support_search_started"),
    count("support_search_completed"),
    count("support_viewed"),
    count("support_bookmarked"),
    count("support_apply_clicked"),
    activityEventLogger.findEvents({ eventTypes: SUPPORT_LIST_EVENT_TYPES, excludeNonMembers: true }),
    // 조회 수와 같은 기준: 끝까지 읽고(1000행에서 자르지 않음) 직원 · 테스트 계정은 뺀다(아래 summarizeCompletedSupportSessions).
    getSupportAssessmentSessionRepository().findAll({ status: "completed", allRows: true }),
    getLeadRepository().listScores(),
    activityEventLogger.listExcludedUserIds(),
  ]);

  const completionRatePercent =
    searchStartedCount > 0 ? Math.round((searchCompletedCount / searchStartedCount) * 100) : 0;

  const topCategories = topN(
    supportEvents
      .filter((e) => e.eventType === "support_viewed" || e.eventType === "support_match_viewed")
      .map((e) => String(e.metadata?.category ?? "")),
    5,
  );
  const topPrograms = topN(
    supportEvents
      .filter((e) => e.eventType === "support_viewed")
      .map((e) => String(e.metadata?.title ?? "")),
    5,
  );

  const { ageGroupCounts, regionCounts, trainingInterestCount, avgLeadScoreOfCompletedUsers } = summarizeCompletedSupportSessions(
    completedSessions,
    leadScores,
    new Set(excludedUserIds),
  );

  return {
    searchStartedCount,
    searchCompletedCount,
    completionRatePercent,
    viewCount,
    bookmarkCount,
    applyClickCount,
    topCategories,
    topPrograms,
    topAgeGroups: ageGroupCounts,
    topRegions: regionCounts,
    trainingInterestCount,
    avgLeadScoreOfCompletedUsers,
  };
}

/**
 * 완료한 지원금 진단으로 연령대 · 지역 순위, 훈련 의향, 완료 회원의 평균 리드 점수를 센다.
 * excludedUserIds(직원 · 관리자 · 테스트 계정)의 진단 · 리드는 뺀다 — 조회 수 카드(excludeNonMembers)와 같은 기준.
 * 비회원(userId 없음) 진단은 센다(이벤트 통계도 비회원 기록은 센다).
 */
export function summarizeCompletedSupportSessions(
  sessions: Pick<SupportAssessmentSession, "userId" | "answers">[],
  leadScores: { userId: string; totalScore: number }[],
  excludedUserIds: ReadonlySet<string>,
) {
  const counted = sessions.filter((s) => !s.userId || !excludedUserIds.has(s.userId));
  const ageGroupCounts = topN(
    counted.map((s) => (s.answers.ageGroup ? labelAgeGroup(s.answers.ageGroup) : "")),
    6,
  );
  const regionCounts = topN(
    counted.map((s) => (s.answers.region ? labelRegion(s.answers.region) : "")),
    17,
  );
  const trainingInterestCount = counted.filter((s) => (s.answers.trainingWillingness ?? 0) >= 4).length;

  const completedUserIds = new Set(counted.map((s) => s.userId).filter((id): id is string => Boolean(id)));
  const scores = leadScores.filter((l) => completedUserIds.has(l.userId)).map((l) => l.totalScore);
  const avgLeadScoreOfCompletedUsers = scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : 0;
  return { ageGroupCounts, regionCounts, trainingInterestCount, avgLeadScoreOfCompletedUsers };
}
