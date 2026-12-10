import "server-only";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { locationUseKey, type LocationUsePurpose } from "@/lib/consent/location-consent";

/*
  위치기반서비스 이용약관 동의 — 서버 쪽 저장 · 철회 · 이용사실 기록(위치정보법).
  저장 자리: profiles.location_consent_at(0121). 비회원 동의는 기기 localStorage 라 서버에 없다.

  이용 · 제공 사실 확인자료(위치정보법 제16조 제2항): activity_events 의 location_used.
  남기는 것은 시각(occurred_at) · 회원(user_id) 또는 비회원 번호(anonymous_id) · 용도(metadata.purpose)뿐 — 좌표는 남기지 않는다.
  같은 사람 · 같은 용도는 한국 날짜로 하루 한 번만(이 서버 인스턴스 기준 — 인스턴스가 여럿이면 하루 몇 번 남을 수 있다).
*/

export const LOCATION_USED_EVENT = "location_used";
export const LOCATION_CONSENT_EVENT = "location_consent_changed";

/** 동의 저장. 이미 동의했으면 처음 시각을 그대로 둔다. 저장된 동의 시각을 돌려준다. */
export async function grantLocationConsent(userId: string, options: { source?: string } = {}): Promise<string> {
  const repo = getProfileRepository();
  const profile = await repo.findById(userId);
  if (!profile) throw new Error("프로필이 없어 위치 동의를 저장하지 못했습니다.");
  if (profile.locationConsentAt) return profile.locationConsentAt;
  const now = new Date().toISOString();
  const saved = await repo.update(userId, { locationConsentAt: now });
  if (!saved?.locationConsentAt) throw new Error("위치 동의를 저장하지 못했습니다.");
  await logActivityEvent({
    userId,
    eventType: LOCATION_CONSENT_EVENT,
    entityType: "location",
    metadata: options.source ? { consent: true, source: options.source } : { consent: true },
  }).catch(() => {});
  return saved.locationConsentAt;
}

/**
 * 철회: 동의 시각을 비우고, 그 회원의 이용 · 제공사실 확인자료(location_used)를 지운다(위치정보법 제24조 — 철회 시 지체 없이 파기).
 * 철회했다는 기록(location_consent_changed)은 위치 자료가 아니라 남긴다.
 */
export async function revokeLocationConsent(userId: string): Promise<void> {
  const repo = getProfileRepository();
  const profile = await repo.findById(userId);
  if (profile?.locationConsentAt) {
    await repo.update(userId, { locationConsentAt: null });
  }
  await deleteLocationUseRecords({ userId });
  await logActivityEvent({
    userId,
    eventType: LOCATION_CONSENT_EVENT,
    entityType: "location",
    metadata: { consent: false },
  }).catch(() => {});
}

/** 이용 · 제공사실 확인자료 지우기(철회). 회원은 user_id, 비회원은 anonymous_id 로. Mock 이면 할 일 없음 */
export async function deleteLocationUseRecords(who: { userId?: string; anonymousId?: string }): Promise<void> {
  const client = createAdminSupabaseClient();
  if (!client) return;
  if (who.userId) {
    const { error } = await client.from("activity_events").delete().eq("event_type", LOCATION_USED_EVENT).eq("user_id", who.userId);
    if (error) throw new Error(`위치 이용 기록을 지우지 못했습니다: ${error.message}`);
  }
  if (who.anonymousId) {
    const { error } = await client
      .from("activity_events")
      .delete()
      .eq("event_type", LOCATION_USED_EVENT)
      .eq("anonymous_id", who.anonymousId);
    if (error) throw new Error(`위치 이용 기록을 지우지 못했습니다: ${error.message}`);
  }
}

/** 하루 한 번 기록의 열쇠 모음(이 인스턴스). 커지면 비운다 — 다시 한 번 남을 뿐이다 */
const logged = new Set<string>();
const LOGGED_MAX = 5000;

/**
 * 위치를 썼다는 기록(좌표 없이). 실패해도 화면은 그대로 — 던지지 않는다.
 * 누가(회원 · 비회원 번호) 없으면 남길 수 없어 넘어간다.
 */
export async function recordLocationUse(input: {
  userId?: string | null;
  anonymousId?: string | null;
  purpose: LocationUsePurpose;
  now?: Date;
}): Promise<void> {
  const who = input.userId ? `u:${input.userId}` : input.anonymousId ? `a:${input.anonymousId}` : null;
  const key = locationUseKey(who, input.purpose, input.now ?? new Date());
  if (!key || logged.has(key)) return;
  if (logged.size >= LOGGED_MAX) logged.clear();
  logged.add(key);
  try {
    await logActivityEvent({
      ...(input.userId ? { userId: input.userId } : { anonymousId: input.anonymousId ?? undefined }),
      eventType: LOCATION_USED_EVENT,
      entityType: "location",
      metadata: { purpose: input.purpose },
    });
  } catch (error) {
    logged.delete(key);
    console.error("[location] 이용 기록 실패", error instanceof Error ? error.message : error);
  }
}
