import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { UiEvent } from "@/types";

/** 회원 한 명의 최근 화면 이동 · 누름 · 알림 열기 기록(어드민 회원 상세용). 표가 없거나 실패하면 빈 목록. */
export async function listUiEventsForUser(userId: string, limit = 500): Promise<UiEvent[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];
  const { data, error } = await admin
    .from("ui_events")
    .select("id, event_type, path, from_path, target, label, zone, source, occurred_at")
    .eq("user_id", userId)
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data.map((row) => ({
    id: String(row.id),
    eventType: row.event_type as UiEvent["eventType"],
    path: row.path ?? undefined,
    fromPath: row.from_path ?? undefined,
    target: row.target ?? undefined,
    label: row.label ?? undefined,
    zone: row.zone ?? undefined,
    source: String(row.source ?? "web"),
    occurredAt: String(row.occurred_at),
  }));
}
