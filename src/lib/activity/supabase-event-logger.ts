import { cookies, headers } from "next/headers";
import type { ActivityEvent, ActivityEventInput } from "@/types";
import { eventSourceFromUserAgent, type EventSource } from "./ui-event-source";
import type { ActivityEventLogger } from "./event-logger";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { throwDataSourceError } from "@/lib/data/errors";
import { fetchAllPages } from "@/lib/data/postgrest-paging";
import { readAcquisitionCookiesServer } from "@/lib/acquisition/acquisition-cookies";
import { applyActivityEventQuery, type ActivityEventQuery, type EventQueryBuilder } from "./event-query";

/** 직원 · 테스트 계정 목록은 자주 바뀌지 않는다. 대시보드 한 번에 여러 번 세므로 잠깐 들고 있는다. */
const EXCLUDED_USERS_TTL_MS = 60_000;

function mapRow(row: Record<string, unknown>): ActivityEvent {
  return {
    id: String(row.id),
    userId: (row.user_id as string | null) ?? undefined,
    anonymousId: (row.anonymous_id as string | null) ?? undefined,
    sessionId: (row.session_id as string | null) ?? undefined,
    eventType: String(row.event_type),
    entityType: (row.entity_type as string | null) ?? undefined,
    entityId: (row.entity_id as string | null) ?? undefined,
    metadata: (row.metadata as Record<string, unknown> | undefined) ?? undefined,
    occurredAt: String(row.occurred_at),
    source: (row.source as string | null) ?? undefined,
  };
}

/**
 * Supabase `activity_events` 테이블 기반 로거.
 * Service Role Client 가 없으면 null 을 반환해 resolveRepository 정책(Mock 폴백/운영 에러)에 맡긴다.
 *
 * 이전 구현은 insert를 fire-and-forget(`void client.from(...)`)으로 처리해 실패를 완전히
 * 무시했고, 조회(`getRecentEvents`/`getEventsByUser`)도 프로세스 메모리만 읽어 서버리스
 * 환경에서 사실상 항상 빈 배열을 반환했다. 이번 수정으로 insert/조회 모두 실제 DB를 사용하고,
 * 에러는 DataSourceError로 던진다.
 */
/**
 * 이 기록이 어디서 왔는지(웹 · 아이폰 앱 · 안드로이드 앱). 기록은 모두 서버에서 쓰므로 그 요청의 User-Agent 로 나눈다.
 * 요청 밖(크론 · 스크립트)에서 쓴 기록은 "server".
 */
async function resolveEventSource(): Promise<EventSource | "server"> {
  try {
    return eventSourceFromUserAgent((await headers()).get("user-agent"));
  } catch {
    return "server";
  }
}

/**
 * 이 브라우저의 유입 경로(proxy.ts 가 쿠키에 남긴 광고 꼬리표 · 앞 사이트). 통계 "어디서 왔나"가 이 칸으로 나눈다.
 * 요청 밖(크론 · 스크립트)이거나 기록이 없으면 빈 값.
 */
async function resolveEventAcquisition(): Promise<{ utm_source?: string; utm_medium?: string; utm_campaign?: string }> {
  try {
    const store = await cookies();
    const { firstTouch, lastTouch } = readAcquisitionCookiesServer((n) => store.get(n)?.value);
    const touch = lastTouch ?? firstTouch;
    if (!touch) return {};
    return { utm_source: touch.utmSource, utm_medium: touch.utmMedium, utm_campaign: touch.utmCampaign };
  } catch {
    return {};
  }
}

export function createSupabaseActivityEventLogger(): ActivityEventLogger | null {
  const client = createAdminSupabaseClient();
  if (!client) return null;

  let excludedCache: { at: number; ids: Promise<string[]> } | null = null;
  /** 통계에서 뺄 회원: 직원 · 관리자(role ≠ USER)와 테스트 계정(is_test). auth-analytics 와 같은 기준(0104). */
  function loadExcludedUserIds(): Promise<string[]> {
    if (excludedCache && Date.now() - excludedCache.at < EXCLUDED_USERS_TTL_MS) return excludedCache.ids;
    const ids = fetchAllPages<{ id: string }>("ActivityEventLogger.excludedUsers", (from, to) =>
      client!.from("profiles").select("id").or("role.neq.USER,is_test.eq.true").order("id").range(from, to),
    ).then((rows) => rows.map((r) => String(r.id)));
    // 실패한 약속을 붙잡아 두지 않는다(다음 호출에서 다시 읽게).
    ids.catch(() => {
      excludedCache = null;
    });
    excludedCache = { at: Date.now(), ids };
    return ids;
  }

  /**
   * Supabase 쿼리 빌더에 조건을 붙이고 원래 타입 그대로 돌려준다.
   * (빌더 타입을 제네릭으로 넘기면 tsc 가 "타입이 너무 깊다"(TS2589)며 멈춰서 여기서만 형을 바꿔 끼운다.)
   */
  function withQuery<T>(builder: T, query: ActivityEventQuery, excluded: string[]): T {
    return applyActivityEventQuery(builder as unknown as EventQueryBuilder, query, excluded) as unknown as T;
  }

  return {
    async log(input: ActivityEventInput): Promise<ActivityEvent> {
      const occurredAt = input.occurredAt ?? new Date().toISOString();
      const { data, error } = await client
        .from("activity_events")
        .insert({
          user_id: input.userId || null,
          anonymous_id: input.anonymousId || null,
          session_id: input.sessionId || null,
          event_type: input.eventType,
          entity_type: input.entityType ?? null,
          entity_id: input.entityId ?? null,
          metadata: input.metadata ?? {},
          source: await resolveEventSource(),
          ...(await resolveEventAcquisition()),
          occurred_at: occurredAt,
        })
        .select("*")
        .single();

      if (error || !data) {
        throwDataSourceError("ActivityEventLogger.log", error ?? new Error("no data returned"));
      }

      if (process.env.NODE_ENV !== "production") {
        console.log("[ActivityEvent:Supabase]", input.eventType, input.userId ?? input.anonymousId);
      }

      return mapRow(data as Record<string, unknown>);
    },

    async getRecentEvents(limit = 50): Promise<ActivityEvent[]> {
      const { data, error } = await client
        .from("activity_events")
        .select("*")
        .order("occurred_at", { ascending: false })
        .limit(limit);
      if (error) throwDataSourceError("ActivityEventLogger.getRecentEvents", error);
      return (data ?? []).map((row) => mapRow(row as Record<string, unknown>));
    },

    async countEvents(query) {
      if (query.eventTypes.length === 0) return 0;
      const excluded = query.excludeNonMembers ? await loadExcludedUserIds() : [];
      const { count, error } = await withQuery(
        client.from("activity_events").select("id", { count: "exact", head: true }),
        query,
        excluded,
      );
      if (error) throwDataSourceError("ActivityEventLogger.countEvents", error);
      return count ?? 0;
    },

    async findEvents(query) {
      if (query.eventTypes.length === 0) return [];
      const excluded = query.excludeNonMembers ? await loadExcludedUserIds() : [];
      const rows = await fetchAllPages<Record<string, unknown>>(
        "ActivityEventLogger.findEvents",
        (from, to) =>
          withQuery(client.from("activity_events").select("*"), query, excluded)
            // 나눠 읽는 동안 순서가 흔들리지 않게 같은 시각이면 id 로 한 번 더 정렬한다.
            .order("occurred_at", { ascending: false })
            .order("id", { ascending: false })
            .range(from, to),
        { maxRows: query.maxRows },
      );
      return rows.map(mapRow);
    },

    listExcludedUserIds() {
      return loadExcludedUserIds();
    },

    async getEventsByUser(userId: string): Promise<ActivityEvent[]> {
      const { data, error } = await client
        .from("activity_events")
        .select("*")
        .eq("user_id", userId)
        .order("occurred_at", { ascending: false })
        .limit(200);
      if (error) throwDataSourceError("ActivityEventLogger.getEventsByUser", error);
      return (data ?? []).map((row) => mapRow(row as Record<string, unknown>));
    },

    async linkAnonymousToUser(anonymousId: string, userId: string): Promise<number> {
      // 화면 · 누름 기록(ui_events)도 같은 회원으로 이어 붙인다. 실패해도 주된 기록 연결은 계속한다.
      await client
        .from("ui_events")
        .update({ user_id: userId, anonymous_id: null })
        .eq("anonymous_id", anonymousId)
        .is("user_id", null)
        .then(() => undefined, () => undefined);
      const { data, error } = await client
        .from("activity_events")
        .update({ user_id: userId, anonymous_id: null })
        .eq("anonymous_id", anonymousId)
        .is("user_id", null)
        .select("id");
      if (error) throwDataSourceError("ActivityEventLogger.linkAnonymousToUser", error);
      return (data ?? []).length;
    },
  };
}
