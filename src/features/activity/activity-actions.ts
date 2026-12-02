"use server";

import { logActivityEvent } from "@/lib/activity/event-logger";
import { getCurrentUser } from "@/lib/auth/session";
import { recalculateLeadScore } from "@/services/lead-score.service";
import type { ActivityEventType } from "@/types";

/**
 * 화면(브라우저)이 직접 남길 수 있는 이벤트만. 나머지(가입 · 진단 완료 · 이력서 완성 등)는 서버 코드가
 * 실제로 데이터를 저장한 뒤에만 남긴다 — 화면에서 보낸 값으로는 만들 수 없어야 포인트 · 리드 점수 근거로 쓸 수 있다.
 */
const CLIENT_EVENT_TYPES = new Set<ActivityEventType>(["consultation_requested"]);

/**
 * Lead Score에 영향을 주는 이벤트 타입.
 * scoring-rules.ts / signal-builder.ts에서 실제로 신호로 사용하는 이벤트만 포함한다.
 * 여기 없는 이벤트는 기록만 하고 재계산을 트리거하지 않는다 (불필요한 부하 방지).
 */
const LEAD_IMPACT_EVENT_TYPES = new Set<ActivityEventType>([
  "assessment_completed",
  "consultation_requested",
  "resume_review_requested",
  "cover_letter_review_requested",
  "support_program_detail_viewed",
  "job_detail_viewed",
  "job_apply_clicked",
  "job_bookmarked",
]);

// 비회원 ID: 보통 UUID, 옛 브라우저 · https 가 아닌 주소에서는 anon-<시각>-<난수> (src/lib/anonymous/anonymous-id.ts, /api/track 과 같은 규칙).
const ANON_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|anon-\d{10,16}-[a-z0-9]{1,16})$/i;
const MAX_METADATA_KEYS = 20;
const MAX_VALUE_CHARS = 2000;

/**
 * 화면이 보낸 부가 정보는 평평한 객체만, 값은 하나씩 잘라 담는다.
 * 상담 신청은 이 값(이름 · 연락처 · 내용)이 곧 신청서라, 통째로 버리면 연락할 방법이 사라진다.
 */
function sanitizeMetadata(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw).slice(0, MAX_METADATA_KEYS)) {
    if (typeof value === "string") out[key.slice(0, 50)] = value.slice(0, MAX_VALUE_CHARS);
    else if (typeof value === "number" || typeof value === "boolean" || value === null) out[key.slice(0, 50)] = value;
  }
  return out;
}

export interface TrackActivityInput {
  anonymousId?: string;
  eventType: ActivityEventType;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * 클라이언트 컴포넌트에서 호출하는 활동 기록 Server Action.
 *
 * 누구의 기록인지는 화면이 보낸 값이 아니라 세션(로그인 쿠키)으로 정한다. 예전에는 화면이 넘긴 userId 를 그대로 믿어
 * 다른 회원 이름으로 아무 이벤트나 만들어 넣을 수 있었다(리드 점수 조작 · 활동 기록 오염).
 * - 로그인했으면 그 회원으로, 아니면 형식이 맞는 비회원 ID 로만 기록한다.
 * - 이벤트 종류는 CLIENT_EVENT_TYPES 만 받는다.
 */
export async function trackActivityAction(input: TrackActivityInput): Promise<void> {
  if (!CLIENT_EVENT_TYPES.has(input.eventType)) return;

  const user = await getCurrentUser();
  const userId = user?.id;
  const anonymousId = !userId && typeof input.anonymousId === "string" && ANON_ID.test(input.anonymousId) ? input.anonymousId : undefined;
  if (!userId && !anonymousId) return;

  const metadata = sanitizeMetadata(input.metadata);

  await logActivityEvent({
    userId,
    anonymousId,
    eventType: input.eventType,
    entityType: typeof input.entityType === "string" ? input.entityType.slice(0, 100) : undefined,
    entityId: typeof input.entityId === "string" ? input.entityId.slice(0, 200) : undefined,
    metadata,
  });

  if (userId && LEAD_IMPACT_EVENT_TYPES.has(input.eventType)) {
    await recalculateLeadScore(userId);
  }
}
