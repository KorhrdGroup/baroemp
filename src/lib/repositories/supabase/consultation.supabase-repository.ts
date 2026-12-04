import type { Consultation, ConsultationStatus } from "@/types";
import type { ConsultationRepository } from "../consultation-repository";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isUuid, unwrapList, unwrapMaybe } from "./query-helpers";

/**
 * 상담 이력 = 상담 신청 표(consultation_requests, 0091).
 * 회원 CRM · 홈 진행 현황(면접 단계) · 리드 점수가 이 저장소로 상담 이력을 읽는다.
 * 장난 · 스팸으로 표시한 신청은 이력으로 치지 않는다.
 * 신청은 consulting-actions.ts 의 DB 함수로만 만들고, 처리 상태는 관리자 상담관리 화면에서 바꾼다.
 * 그래서 이 저장소는 읽기만 한다.
 */

const COLUMNS = "id,user_id,channel,status,topic,handled_at,created_at,updated_at";
const LIST_LIMIT = 200;

type Row = {
  id: string;
  user_id: string | null;
  channel: Consultation["channel"];
  status: string;
  topic: string;
  handled_at: string | null;
  created_at: string;
  updated_at: string;
};

// 신청 표의 처리 상태 → 상담 도메인 상태
const STATUS_MAP: Record<string, ConsultationStatus> = {
  new: "requested",
  contacted: "requested",
  scheduled: "scheduled",
  done: "completed",
  cancelled: "cancelled",
};

function toConsultation(row: Row): Consultation {
  const status = STATUS_MAP[row.status] ?? "requested";
  return {
    id: row.id,
    userId: row.user_id ?? "",
    channel: row.channel,
    status,
    requestStatus: row.status,
    requestedTopic: row.topic,
    completedAt: status === "completed" ? (row.handled_at ?? undefined) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function readOnly(): never {
  throw new Error("ConsultationRepository: 상담 신청은 신청 화면(DB 함수)과 관리자 상담관리에서만 바꿉니다.");
}

export function createSupabaseConsultationRepository(): ConsultationRepository | null {
  const client = createAdminSupabaseClient();
  if (!client) return null;

  return {
    async findAll(filter) {
      let query = client
        .from("consultation_requests")
        .select(COLUMNS)
        .neq("status", "spam")
        .order("created_at", { ascending: false })
        .limit(LIST_LIMIT);
      if (filter?.userId !== undefined) {
        // 회원 ID 가 uuid 가 아니면(mock 계정 등) 이력이 없는 것으로 본다.
        if (!isUuid(filter.userId)) return [];
        query = query.eq("user_id", filter.userId);
      }
      const rows = unwrapList("ConsultationRepository.findAll", await query);
      return (rows as Row[]).map(toConsultation);
    },

    async findById(id) {
      if (!isUuid(id)) return null;
      const row = unwrapMaybe(
        "ConsultationRepository.findById",
        await client.from("consultation_requests").select(COLUMNS).eq("id", id).neq("status", "spam").maybeSingle(),
      );
      return row ? toConsultation(row as Row) : null;
    },

    async create(): Promise<Consultation> {
      return readOnly();
    },
    async update(): Promise<Consultation | null> {
      return readOnly();
    },
    async remove(): Promise<boolean> {
      return readOnly();
    },
  };
}
