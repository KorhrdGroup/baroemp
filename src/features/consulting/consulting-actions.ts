"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { hashClientIp } from "@/lib/security/client-ip";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { recalculateLeadScore } from "@/services/lead-score.service";
import { after } from "next/server";
import { sendTemplateAlimtalk } from "@/lib/alimtalk";
import { buildConsultReceipt, isMobilePhone, safeRecipientName } from "@/lib/alimtalk/templates";

export interface ConsultingRequestInput {
  name: string;
  phone: string;
  channel: string;
  topic: string;
  anonymousId?: string;
  /** 사람 눈에는 보이지 않는 칸. 채워져 있으면 자동 입력 프로그램으로 보고 저장하지 않는다. */
  website?: string;
}

export type ConsultingRequestResult = { ok: true } | { ok: false; error: string };

const CHANNELS = new Set(["phone", "video", "in_person", "chat"]);
/** 비회원 상담 접수 알림톡: 최근 1시간 전체 상한 */
const GUEST_RECEIPT_PER_HOUR = 30;
// 비회원 ID 형식(src/lib/anonymous/anonymous-id.ts, /api/track 과 같은 규칙).
const ANON_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|anon-\d{10,16}-[a-z0-9]{1,16})$/i;

/**
 * 1:1 취업컨설팅 신청.
 * 신청서는 consultation_requests 표에 저장하고(서버만 접근), 활동 기록에는 "신청했다"는 사실만 남긴다.
 * 횟수 제한 · 중복 확인은 DB 함수(submit_consultation_request)가 잠근 채로 한 번에 처리한다.
 */
export async function submitConsultingRequestAction(input: ConsultingRequestInput): Promise<ConsultingRequestResult> {
  // 자동 입력 프로그램: 접수된 것처럼 보여 주고 저장하지 않는다(다시 시도할 이유를 주지 않으려고).
  if (typeof input.website === "string" && input.website.trim()) return { ok: true };

  const name = String(input.name ?? "").trim();
  const phone = String(input.phone ?? "").replace(/[^0-9]/g, "");
  const channel = String(input.channel ?? "");
  // "[바로취업_포인트]" 머리는 포인트 사용 신청(DB 함수)만 붙인다. 회원이 적은 글이 그 머리로 시작하면 관리자 화면에 포인트 딱지가 붙으므로 뗀다
  const topic = String(input.topic ?? "").trim().replace(/^(?:\[바로취업_포인트\]\s*)+/, "").trim();

  if (!name || name.length > 50) return { ok: false, error: "이름을 확인해 주세요." };
  if (!/^0[0-9]{8,10}$/.test(phone)) return { ok: false, error: "연락처를 다시 확인해 주세요. 예: 010-1234-5678" };
  if (!CHANNELS.has(channel)) return { ok: false, error: "상담 방법을 골라 주세요." };
  if (!topic || topic.length > 2000) return { ok: false, error: "상담 희망 내용을 2,000자 안으로 적어 주세요." };

  const admin = createAdminSupabaseClient();
  if (!admin) return { ok: false, error: "지금은 신청을 받을 수 없어요. 잠시 후 다시 시도해 주세요." };

  const user = await getCurrentUser();
  const userId = user?.id ?? null;
  const anonymousId = !userId && typeof input.anonymousId === "string" && ANON_ID.test(input.anonymousId) ? input.anonymousId : null;

  const { data, error } = await admin.rpc("submit_consultation_request", {
    p_user: userId,
    p_anonymous_id: anonymousId,
    p_name: name,
    p_phone: phone,
    p_channel: channel,
    p_topic: topic,
    p_ip_hash: await hashClientIp("consult"),
  });
  const row = (Array.isArray(data) ? data[0] : data) as { result?: string; out_id?: string } | null;

  if (error || !row?.result) {
    console.error("[consulting] submit failed", error);
    return { ok: false, error: "신청을 저장하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
  if (row.result === "limited") {
    return { ok: false, error: "신청이 너무 많이 들어왔어요. 내일 다시 신청하시거나 고객센터로 연락해 주세요." };
  }
  // 'duplicate' 는 이미 접수된 신청이 있다는 뜻이라 회원에게는 접수됨으로 안내한다.
  if (row.result === "created") {
    // 활동 기록 · 리드 점수는 부가 기능이라 실패해도 신청은 접수된 것으로 본다.
    await logActivityEvent({
      userId: userId ?? undefined,
      anonymousId: anonymousId ?? undefined,
      eventType: "consultation_requested",
      entityType: "consultation_request",
      entityId: row.out_id,
      metadata: { channel },
    }).catch((e) => console.error("[consulting] activity log failed", e));
    if (userId) await recalculateLeadScore(userId).catch(() => {});
    // 접수 안내 알림톡(UP_0019, 12-14): 신청서에 적은 번호로. 응답을 늦추지 않게 응답 뒤에 보내고, 실패해도 신청은 접수된 것이다.
    // 새로 접수된 것만(중복 · 한도 초과는 안 보낸다 — 남의 번호로 여러 번 보내는 데 쓰이지 않게 DB 함수의 한도를 그대로 탄다).
    // 본문에는 신청자가 쓴 글을 넣지 않는다: 상담 주제 자리는 상담 방식 이름, 이름은 이름처럼 보일 때만(templates.ts, Opus 리뷰). 휴대폰 번호일 때만
    const receivedAt = new Date();
    if (isMobilePhone(phone)) after(async () => {
      // 비회원 접수는 최근 1시간 전체 30건까지만 알림톡(번호 · IP 를 바꿔 가며 쓰여도 요금 · 채널 신고가 끝없이 늘지 않게, Opus 재리뷰). 접수는 그대로 받는다
      if (!userId) {
        const { count } = await admin
          .from("consultation_requests")
          .select("id", { count: "exact", head: true })
          .is("user_id", null)
          .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
        if ((count ?? 0) > GUEST_RECEIPT_PER_HOUR) {
          console.warn("[consulting] 비회원 접수 알림톡 한도로 건너뜀", { request: row.out_id });
          return;
        }
      }
      const sent = await sendTemplateAlimtalk({ phone, name: safeRecipientName(name), message: buildConsultReceipt({ name, channel, receivedAt }) }).catch(
        (e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }),
      );
      if (!sent.ok) console.error("[consulting] 접수 알림톡 실패", { request: row.out_id, error: "error" in sent ? sent.error : undefined });
    });
  }
  return { ok: true };
}
