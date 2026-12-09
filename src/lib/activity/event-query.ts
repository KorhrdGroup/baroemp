import type { ActivityEvent } from "@/types";

/**
 * activity_events 를 "종류 · 기간"으로 좁혀 세거나 읽을 때의 조건.
 *
 * 예전 분석 서비스는 getRecentEvents(3000) 으로 최근 이벤트를 통째로 올린 뒤 메모리에서 걸렀는데,
 * PostgREST 가 1000행에서 조용히 자르므로 실제로는 "최근 1000건 중"의 숫자가 나왔다.
 * 이제는 필요한 종류만 DB 에서 고르고, 숫자는 count(head) 로, 목록은 1000행씩 나눠 끝까지 읽는다.
 */
export interface ActivityEventQuery {
  /** 고를 이벤트 종류(event_type). 비우면 아무것도 고르지 않는다. */
  eventTypes: string[];
  /** 이 시각(ISO) 이후만. 없으면 전체 기간. */
  since?: string;
  /** 회원 기록만(user_id 있음). 비회원(anonymous) 기록은 뺀다. */
  membersOnly?: boolean;
  /**
   * 직원 · 관리자(role ≠ USER) · 테스트 계정(is_test) 기록을 뺀다(0104 규칙 — 통계에서 제외).
   * 비회원 기록은 그대로 센다.
   */
  excludeNonMembers?: boolean;
  /** 목록 읽기 상한(최신순으로 이만큼). 기본은 postgrest-paging 의 DEFAULT_MAX_ROWS. */
  maxRows?: number;
}

/**
 * 뺄 회원 id 목록 → "user_id 가 비었거나(비회원) 목록에 없음" 조건.
 * not.in 만 쓰면 user_id 가 null 인 비회원 기록까지 빠지므로(NULL NOT IN … 은 거짓) is.null 을 함께 건다.
 */
export function excludeUsersOrFilter(userIds: string[]): string | null {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return null;
  return `user_id.is.null,user_id.not.in.(${ids.join(",")})`;
}

/** PostgREST 쿼리 빌더 중 여기서 쓰는 부분만(테스트에서 가짜로 바꿔 끼우기 쉽게). */
export interface EventQueryBuilder {
  in(column: string, values: string[]): this;
  gte(column: string, value: string): this;
  not(column: string, operator: string, value: null): this;
  or(filter: string): this;
}

/** 조건을 쿼리에 붙인다. excludedUserIds 는 excludeNonMembers 일 때 부르는 쪽이 미리 읽어 넘긴다. */
export function applyActivityEventQuery(
  query: EventQueryBuilder,
  filter: ActivityEventQuery,
  excludedUserIds: string[] = [],
): EventQueryBuilder {
  let q = query.in("event_type", filter.eventTypes);
  if (filter.since) q = q.gte("occurred_at", filter.since);
  if (filter.membersOnly) q = q.not("user_id", "is", null);
  if (filter.excludeNonMembers) {
    const or = excludeUsersOrFilter(excludedUserIds);
    if (or) q = q.or(or);
  }
  return q;
}

/** 메모리(Mock) 로거용: 같은 조건을 배열에 적용한다. */
export function matchesActivityEventQuery(
  event: ActivityEvent,
  filter: ActivityEventQuery,
  excludedUserIds: ReadonlySet<string> = new Set(),
): boolean {
  if (!filter.eventTypes.includes(event.eventType)) return false;
  if (filter.since && event.occurredAt < filter.since) return false;
  if (filter.membersOnly && !event.userId) return false;
  if (filter.excludeNonMembers && event.userId && excludedUserIds.has(event.userId)) return false;
  return true;
}
