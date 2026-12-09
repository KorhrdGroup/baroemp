import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isConsultationStatus, type ConsultationRequestStatus } from "@/lib/consultation/constants";
import {
  CONSULTATION_FILTERS,
  pageRange,
  pointUseRequestIdFromTopic,
  resolveListPage,
  type ConsultationFilter,
} from "@/lib/consultation/admin-list";
import { isPointUseStatus, isPointUseTopic, type PointUseStatus } from "@/lib/points/use-places";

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
  /**
   * 앱 교육포인트 쓰기로 들어온 줄(DB 0115)이면 그 사용 신청. 처리(사용 처리 · 취소)는 포인트 관리에서만 한다.
   * requestId 를 못 찾으면 null(포인트 관리 사용 신청 목록으로 안내), status 를 못 읽으면 undefined.
   */
  pointUse?: { requestId: string | null; status?: PointUseStatus };
}

interface RequestRow {
  id: string;
  user_id: string | null;
  name: string;
  phone: string;
  channel: string;
  topic: string | null;
  status: string;
  created_at: string;
}

export interface ConsultationListResult {
  items: ConsultationRequestRow[];
  /** 고른 탭의 전체 건수(페이지 나눔용) */
  total: number;
  /** 탭별 건수(all 포함) */
  counts: Record<ConsultationFilter, number>;
}

/**
 * 상담 신청 목록(탭 · 페이지). 목록을 못 불러오면 던진다 — 빈 목록을 돌려주면 관리자에게 "신청 없음"으로 잘못 보인다.
 * 포인트 사용 신청 줄(DB 0115)은 그 사용 신청 id · 상태를 함께 붙인다(처리는 포인트 관리에서).
 */
export async function listConsultationRequests(input: {
  filter: ConsultationFilter;
  page: number;
  pageSize: number;
}): Promise<ConsultationListResult> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("상담 신청 목록을 불러올 수 없습니다(서버 설정).");

  const { from, to } = pageRange(input.page, input.pageSize);
  let listQuery = admin
    .from("consultation_requests")
    .select("id, user_id, name, phone, channel, topic, status, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  if (input.filter !== "all") listQuery = listQuery.eq("status", input.filter);

  const countOf = async (status: ConsultationFilter) => {
    let q = admin.from("consultation_requests").select("id", { count: "exact", head: true });
    if (status !== "all") q = q.eq("status", status);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  };

  const [listRes, countList] = await Promise.all([
    listQuery,
    Promise.all(CONSULTATION_FILTERS.map(async (f) => [f, await countOf(f)] as const)).catch((error: unknown) => {
      console.error("[consultation-requests] count failed", error);
      return null;
    }),
  ]);
  if (!countList) throw new Error("상담 신청 건수를 불러오지 못했습니다.");
  const counts = Object.fromEntries(countList) as Record<ConsultationFilter, number>;
  // 마지막 쪽 뒤(PGRST103)는 오류 대신 빈 쪽 + 탭 건수로 — 화면이 "앞 쪽으로 돌아가 주세요"를 보여 준다.
  const page = resolveListPage(listRes as { data: RequestRow[] | null; error: unknown; count: number | null }, counts[input.filter]);
  if (!page) {
    console.error("[consultation-requests] load failed", listRes.error);
    throw new Error("상담 신청 목록을 불러오지 못했습니다.");
  }
  const rows = page.rows;

  // 회원 신청 건은 프로필 이름을 같이 보여준다 (폼 이름과 계정 이름이 다를 수 있다).
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
  const memberNames = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await admin.from("profiles").select("id, name").in("id", userIds);
    for (const p of profiles ?? []) memberNames.set(String(p.id), String(p.name ?? ""));
  }

  // 포인트 사용 신청 줄 → 사용 신청 id · 상태. 못 읽어도 목록은 보이게(id 는 내용의 "신청 번호"로 대신 찾는다).
  const pointRowIds = rows.filter((r) => isPointUseTopic(r.topic)).map((r) => r.id);
  const pointUse = new Map<string, { id: string; status: PointUseStatus }>();
  if (pointRowIds.length > 0) {
    const { data, error } = await admin
      .from("point_use_requests")
      .select("id, status, consultation_request_id")
      .in("consultation_request_id", pointRowIds);
    if (error) console.error("[consultation-requests] point use lookup failed", error.message);
    for (const p of (data ?? []) as { id: string; status: string; consultation_request_id: string | null }[]) {
      if (p.consultation_request_id && isPointUseStatus(p.status)) pointUse.set(p.consultation_request_id, { id: p.id, status: p.status });
    }
  }

  const items = rows.map((r) => {
    const isPoint = isPointUseTopic(r.topic);
    const linked = pointUse.get(r.id);
    return {
      id: r.id,
      requestedAt: r.created_at,
      name: r.name,
      phone: r.phone,
      topic: r.topic ?? undefined,
      channel: r.channel,
      status: isConsultationStatus(r.status) ? r.status : "new",
      memberName: r.user_id ? memberNames.get(r.user_id) : undefined,
      userId: r.user_id ?? undefined,
      pointUse: isPoint
        ? { requestId: linked?.id ?? pointUseRequestIdFromTopic(r.topic), status: linked?.status }
        : undefined,
    } satisfies ConsultationRequestRow;
  });

  return { items, total: page.total, counts };
}

/** 상담 줄에 딸린 포인트 사용 신청이 처리(requested 가 아님)됐는지. 못 찾거나 못 읽으면 false(막는 쪽). */
async function isPointUseDecided(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  consultationId: string,
  topic: string | null,
): Promise<boolean> {
  const { data, error } = await admin.from("point_use_requests").select("status").eq("consultation_request_id", consultationId).maybeSingle();
  if (error) {
    console.error("[consultation-requests] point use read failed", error.message);
    return false;
  }
  let status = (data as { status: string } | null)?.status;
  if (!status) {
    // 상담 줄과의 연결이 끊긴 경우(on delete set null 등) 내용의 "신청 번호"로 찾는다
    const requestId = pointUseRequestIdFromTopic(topic);
    if (!requestId) return false;
    const byId = await admin.from("point_use_requests").select("status").eq("id", requestId).maybeSingle();
    if (byId.error) return false;
    status = (byId.data as { status: string } | null)?.status;
  }
  return isPointUseStatus(status) && status !== "requested";
}

export type UpdateConsultationStatusResult = { ok: true } | { ok: false; reason: "not_found" | "point_use" | "error" };

/**
 * 처리 상태 바꾸기. 누가 · 언제 바꿨는지 함께 남긴다. 권한 확인은 호출하는 Server Action 이 한다.
 * 포인트 사용 신청 줄("[바로취업_포인트]")은 그 사용 신청이 처리 전이면 바꾸지 않는다 — 여기서 "상담 완료"로 바꿔도
 * point_use_requests 는 처리 전으로 남아 회원 포인트가 계속 잠긴다. 먼저 포인트 관리 > 사용 신청에서 "사용 처리" · "취소"를 한다.
 */
export async function updateConsultationRequestStatus(
  id: string,
  status: ConsultationRequestStatus,
  adminUserId: string,
): Promise<UpdateConsultationStatusResult> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { ok: false, reason: "error" };
  const { data: current, error: readError } = await admin.from("consultation_requests").select("id, topic").eq("id", id).maybeSingle();
  if (readError) {
    console.error("[consultation-requests] status read failed", readError);
    return { ok: false, reason: "error" };
  }
  if (!current) return { ok: false, reason: "not_found" };
  const topic = (current as { topic: string | null }).topic;
  if (isPointUseTopic(topic)) {
    // 사용 신청이 이미 처리(사용 처리 · 취소)됐으면 상담 줄 상태는 바꿔도 된다(잠긴 포인트가 없다). 처리 전이거나 모르면 막는다.
    const decided = await isPointUseDecided(admin, id, topic);
    if (!decided) return { ok: false, reason: "point_use" };
  }

  const { data, error } = await admin
    .from("consultation_requests")
    .update({ status, handled_by: adminUserId, handled_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) {
    console.error("[consultation-requests] status update failed", error);
    return { ok: false, reason: "error" };
  }
  return (data?.length ?? 0) > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}
