import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";

/*
  관리자 > 앱 푸시 > 푸시별 반응 (이사님 요청 30번: 푸시별 발송 → 열람 → 행동 수).
  숫자는 DB 함수 admin_push_funnel 이 센다(supabase/migrations/0108_push_funnel.sql — 세는 기준은 그 파일 주석).
  - 테스트 계정 · 직원은 빠져 있다. 시험 발송(내 기기)은 목록에 없다.
  - campaignId 가 null 인 줄은 "어느 푸시인지 모름": 이 기능 전에 연 기록이라 보낸 수를 알 수 없다.
*/

/** 열고 나서 이 시간 안에 한 활동만 "행동"으로 센다(근거는 0108 주석). */
export const PUSH_ACTION_HOURS = 24;

export interface PushFunnelRow {
  campaignId: string | null;
  title: string | null;
  body: string | null;
  url: string | null;
  target: "member" | "all" | null;
  sentAt: string | null;
  /** FCM 이 받은 기기 수(테스트 · 직원 기기 포함 그대로). 보내는 중이면 null */
  devicesSent: number | null;
  devicesFailed: number | null;
  /** 받은 회원 수(테스트 · 직원 제외, 같은 회원의 여러 기기는 1명) */
  members: number;
  /** 받은 비로그인 기기 수 */
  guests: number;
  /** 연 사람(같은 사람 여러 번 열어도 1명) */
  opened: number;
  /** 연 뒤 PUSH_ACTION_HOURS 안에 의미 있는 활동을 한 사람 */
  acted: number;
}

export interface PushFunnel {
  rows: PushFunnelRow[];
  /** 함수를 못 불렀는지(마이그레이션 0108 적용 전 등) */
  failed: boolean;
}

interface FunnelDbRow {
  campaign_id: string | null;
  title: string | null;
  body: string | null;
  url: string | null;
  target: string | null;
  sent_at: string | null;
  devices_sent: number | null;
  devices_failed: number | null;
  recipient_members: number | string | null;
  recipient_guests: number | string | null;
  opened: number | string | null;
  acted: number | string | null;
}

const num = (v: number | string | null) => Number(v ?? 0) || 0;

/** 관리자만. 서비스 키로 읽으므로 여기서도 한 번 더 확인한다(요청당 한 번만 조회돼 비용은 없다). */
export async function getPushFunnel(limit = 50): Promise<PushFunnel> {
  const viewer = await requireAdmin("/admin/push");
  if (!viewer) throw new Error("관리자만 볼 수 있습니다.");
  const admin = createAdminSupabaseClient();
  if (!admin) return { rows: [], failed: true };
  const { data, error } = await admin.rpc("admin_push_funnel", { p_limit: limit, p_action_hours: PUSH_ACTION_HOURS });
  if (error) {
    console.error("[push-funnel] rpc failed", { code: error.code });
    return { rows: [], failed: true };
  }
  const rows = ((data ?? []) as FunnelDbRow[]).map(
    (r): PushFunnelRow => ({
      campaignId: r.campaign_id,
      title: r.title,
      body: r.body,
      url: r.url,
      target: r.target === "member" || r.target === "all" ? r.target : null,
      sentAt: r.sent_at,
      devicesSent: r.devices_sent,
      devicesFailed: r.devices_failed,
      members: num(r.recipient_members),
      guests: num(r.recipient_guests),
      opened: num(r.opened),
      acted: num(r.acted),
    }),
  );
  return { rows, failed: false };
}
