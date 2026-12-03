import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isConsultationStatus, type ConsultationRequestStatus } from "@/lib/consultation/constants";

/**
 * 취업 컨설팅 신청 조회 (어드민 전용).
 * 신청서는 consultation_requests 표에 있다(0091). 서버(service_role)만 읽는다.
 */
export { CONSULTATION_STATUSES, CONSULTATION_STATUS_LABELS, CONSULTATION_CHANNEL_LABELS } from "@/lib/consultation/constants";
export type { ConsultationRequestStatus } from "@/lib/consultation/constants";

export interface ConsultationRequestRow {
  id: string;
  requestedAt: string;
  name: string;
  phone?: string;
  topic?: string;
  channel?: string;
  status: ConsultationRequestStatus;
  /** 로그인 상태로 신청했으면 회원 이름 (비회원 신청은 undefined) */
  memberName?: string;
  userId?: string;
}

interface RequestRow {
  id: string;
  user_id: string | null;
  name: string;
  phone: string;
  channel: string;
  topic: string;
  status: string;
  created_at: string;
}

/** 목록을 못 불러오면 던진다 — 빈 목록을 돌려주면 관리자에게 "신청 없음"으로 잘못 보인다. */
export async function getConsultationRequests(limit = 300): Promise<ConsultationRequestRow[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("상담 신청 목록을 불러올 수 없습니다(서버 설정).");

  const { data, error } = await admin
    .from("consultation_requests")
    .select("id, user_id, name, phone, channel, topic, status, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[consultation-requests] load failed", error);
    throw new Error("상담 신청 목록을 불러오지 못했습니다.");
  }

  const rows = (data ?? []) as RequestRow[];

  // 회원 신청 건은 프로필 이름을 같이 보여준다 (폼 이름과 계정 이름이 다를 수 있다).
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
  const memberNames = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await admin.from("profiles").select("id, name").in("id", userIds);
    for (const p of profiles ?? []) memberNames.set(String(p.id), String(p.name ?? ""));
  }

  return rows.map((r) => ({
    id: r.id,
    requestedAt: r.created_at,
    name: r.name,
    phone: r.phone,
    topic: r.topic,
    channel: r.channel,
    status: isConsultationStatus(r.status) ? r.status : "new",
    memberName: r.user_id ? memberNames.get(r.user_id) : undefined,
    userId: r.user_id ?? undefined,
  }));
}

/** 처리 상태 바꾸기. 누가 · 언제 바꿨는지 함께 남긴다. 권한 확인은 호출하는 Server Action 이 한다. */
export async function updateConsultationRequestStatus(id: string, status: ConsultationRequestStatus, adminUserId: string): Promise<boolean> {
  const admin = createAdminSupabaseClient();
  if (!admin) return false;
  const { data, error } = await admin
    .from("consultation_requests")
    .update({ status, handled_by: adminUserId, handled_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) console.error("[consultation-requests] status update failed", error);
  return !error && (data?.length ?? 0) > 0;
}
