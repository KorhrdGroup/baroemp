import type { ConsultationRequestStatus } from "@/lib/consultation/constants";
import { pointUseRequestIdFromTopic } from "@/lib/consultation/admin-list";

/*
  포인트 사용 신청 처리 → 연결된 상담 줄(consultation_requests "[바로취업_포인트]") 상태 맞추기(12/9 점검 리뷰).
  예전에는 포인트 관리에서 "사용 처리 · 취소"를 해도 상담 줄은 '새 신청'으로 남아 취업 컨설팅 화면에 처리 전처럼 쌓였다.
  DB 함수(0115 admin_decide_point_use)는 그대로 두고, 처리가 끝난 뒤 서버가 상담 줄만 바꾼다(point-use.service decidePointUse).
  상담 줄 찾기는 취업 컨설팅 목록과 같은 순서: point_use_requests.consultation_request_id → 없으면 내용의 "신청 번호 <id>".
  server-only 가 없어 가짜 저장소로 단위 테스트한다(point-use-sync.test.ts).
*/

/** 사용 처리 → 상담 완료, 취소 → 취소 */
export function consultationStatusForPointDecision(decision: "used" | "cancelled"): ConsultationRequestStatus {
  return decision === "used" ? "done" : "cancelled";
}

export interface PointConsultationSyncStore {
  /** point_use_requests.consultation_request_id */
  linkedConsultationId(requestId: string): Promise<{ id: string | null; error?: string }>;
  /** 내용에 "신청 번호 <requestId>"가 든 상담 줄 후보(id · topic) */
  consultationsMentioning(requestId: string): Promise<{ rows: { id: string; topic: string | null }[]; error?: string }>;
  /** 상담 줄 상태 바꾸기(누가 · 언제 함께). 바뀐 줄 수 */
  updateStatus(consultationId: string, status: ConsultationRequestStatus): Promise<{ updated: number; error?: string }>;
}

export type PointConsultationSyncResult =
  | { ok: true; consultationId: string; status: ConsultationRequestStatus }
  /** 연결된 상담 줄이 없음(지워졌거나 예전 신청) — 할 일 없음 */
  | { ok: true; consultationId: null }
  | { ok: false; error: string };

/** 던지지 않는다. 실패해도 포인트 처리는 이미 끝났으므로 부르는 쪽은 로그만 남긴다. */
export async function syncConsultationForPointDecision(
  store: PointConsultationSyncStore,
  requestId: string,
  decision: "used" | "cancelled",
): Promise<PointConsultationSyncResult> {
  try {
    const linked = await store.linkedConsultationId(requestId);
    if (linked.error) return { ok: false, error: `상담 줄 연결 읽기 실패: ${linked.error}` };
    let consultationId = linked.id;
    if (!consultationId) {
      // 연결이 끊긴 경우(on delete set null 등) 내용의 신청 번호로 찾는다 — 번호가 정확히 같은 포인트 줄만.
      const found = await store.consultationsMentioning(requestId);
      if (found.error) return { ok: false, error: `상담 줄 찾기 실패: ${found.error}` };
      const want = requestId.toLowerCase();
      consultationId = found.rows.find((r) => pointUseRequestIdFromTopic(r.topic) === want)?.id ?? null;
    }
    if (!consultationId) return { ok: true, consultationId: null };
    const status = consultationStatusForPointDecision(decision);
    const updated = await store.updateStatus(consultationId, status);
    if (updated.error) return { ok: false, error: `상담 줄 상태 바꾸기 실패: ${updated.error}` };
    if (updated.updated === 0) return { ok: true, consultationId: null };
    return { ok: true, consultationId, status };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
