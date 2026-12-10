import "server-only";
import { after } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  adminPointUseErrorMessage,
  isPointUseStatus,
  isUsePlaceId,
  pointUseErrorFromDb,
  type PointUseErrorCode,
  type PointUseStatus,
  type UsePlaceId,
} from "@/lib/points/use-places";
import { staleUseRequestAlerts, type StaleUseRequestAlert } from "@/lib/points/admin-use-alerts";
import { syncConsultationForPointDecision, type PointConsultationSyncStore } from "@/lib/consultation/point-use-sync";

/*
  교육포인트 쓰기(사용 신청) 1단계 (12/9 사용자 결정, DB 0115_point_use_requests).
  - 회원이 신청하면 DB 함수 request_point_use 하나가 한 거래 안에서: 회원 잠금 → 인증 번호 · 허용 금액 · 잔액 · 30초 안 똑같은 신청(두 번 누름) 확인(0124 부터 처리 전 신청이 있어도 또 신청할 수 있다)
    → 소멸이 가까운 적립분부터 잠금(장부 음수 줄) → 관리자 상담 신청(consultation_requests, "[바로취업_포인트]") → 사용 신청 한 줄.
  - 관리자가 상담 뒤 사용 처리(used) 또는 취소(cancelled, 원래 적립 줄로 되돌림)를 누른다(admin_decide_point_use).
  - 한평생 오피스(학점은행제 문의 DB · 영업 워크스페이스)로 보낸다: forwardToOffice — 신청 직후(응답 뒤 after) 한 번, 실패하면 관리자 화면에서 다시 보내기.
  - 학점은행제 쓰기 스위치: POINT_USE_CREDIT_OFF=1 이면 닫는다(진흥원 규정 확인 전 끌 수 있게). 화면에는 "준비 중".
*/

export interface PointUseRequestRow {
  id: string;
  place: UsePlaceId;
  amount: number;
  status: PointUseStatus;
  createdAt: string;
  decidedAt: string | null;
  /** 자격증 발급비일 때 고른 자격증들(12/10 DB 0125, 최대 10개). 학점은행제 · 이름 없는 예전 신청은 빈 목록 */
  certNames: string[];
}

export interface AdminPointUseRequestRow extends PointUseRequestRow {
  userId: string;
  memberName: string;
  decidedByName: string | null;
  consultationRequestId: string | null;
  officeSentAt: string | null;
  officeError: string | null;
  officeCancelSentAt: string | null;
}

/** 학점은행제 쓰기를 닫았는지(Vercel 환경변수 POINT_USE_CREDIT_OFF=1). */
export function isCreditUseOff(): boolean {
  return process.env.POINT_USE_CREDIT_OFF === "1";
}

/** 지금 쓸 수 있는 쓰는 곳인지(스위치 반영). */
export function isPlaceOpen(place: UsePlaceId): boolean {
  return place === "credit" ? !isCreditUseOff() : true;
}

/**
 * 한평생 오피스로 보내기(오피스 POST /api/hakjeom/baro-points, 작업 폴더 KorhrdGroupDB-baro-points).
 * - 오피스 학점은행제 문의 DB 에 유입경로 "바로취업_포인트" · 상담대기로 들어가고, 상세 화면에 "30,000원 할인"이 칸으로 보인다.
 * - 보내는 것: 신청 번호 · 이름 · 휴대폰 번호 · 쓰는 곳 · 금액 · 신청 시각 · 제3자 제공 동의 시각. 동의(consent_at) 없는 신청은 없다(DB not null).
 * - 학점은행제(credit)는 오피스 문의 DB 로, 자격증 발급비(cert)는 오피스 민간자격증 → 학점연계 신청으로 간다(12/10, 고른 자격증들 certNames 를 함께 — 오피스는 학점연계 신청 1건의 「신청 자격증」에 모두 적는다).
 * - 설정(OFFICE_BARO_POINTS_URL · BARO_POINTS_WEBHOOK_SECRET)이 없으면 보내지 않고 "설정 없음"을 남긴다.
 * - 같은 신청 번호는 오피스가 한 번만 넣으므로 다시 보내도 안전하다. 던지지 않는다 — 결과는 office_* 칸에 남긴다.
 */
export async function forwardToOffice(requestId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = createAdminSupabaseClient();
  if (!client) return { ok: false, error: "DB 연결 실패" };
  const record = async (patch: { office_sent_at?: string; office_ref?: string | null; office_error: string | null }) => {
    const { error } = await client.from("point_use_requests").update(patch).eq("id", requestId);
    if (error) console.error("[point-use] 오피스 결과 기록 실패", error.message);
  };
  const { data, error } = await client
    .from("point_use_requests")
    .select("id, place, amount, status, created_at, consent_at, office_sent_at, cert_name, cert_names, consultation_requests(name, phone)")
    .eq("id", requestId)
    .maybeSingle();
  if (error || !data) {
    console.error("[point-use] 오피스 전송용 신청 조회 실패", error?.message);
    return { ok: false, error: "신청을 찾지 못함" };
  }
  const row = data as unknown as {
    place: string;
    amount: number;
    status: string;
    created_at: string;
    consent_at: string;
    office_sent_at: string | null;
    cert_name: string | null;
    cert_names: string[] | null;
    consultation_requests: { name: string | null; phone: string | null } | null;
  };
  if (row.office_sent_at) return { ok: true };
  if (row.place !== "credit" && row.place !== "cert") return { ok: false, error: "오피스가 받지 않는 쓰는 곳" };
  const certs = certNamesOf(row);
  if (row.place === "cert" && certs.length === 0) {
    // 0123 전 자격증 신청 — 어느 자격증인지 몰라 학점연계 신청을 만들 수 없다(관리자 상담 줄로만 처리)
    await record({ office_error: "자격증 이름 없음" });
    return { ok: false, error: "자격증 이름 없음" };
  }
  // 취소 · 사용 처리가 끝난 신청은 보내지 않는다(취소된 신청이 오피스에 새 할인 문의로 들어가지 않게)
  if (row.status !== "requested") return { ok: false, error: "처리 전 신청만 보낼 수 있음" };
  const url = process.env.OFFICE_BARO_POINTS_URL;
  const secret = process.env.BARO_POINTS_WEBHOOK_SECRET;
  if (!url || !secret) {
    await record({ office_error: "연동 설정 없음" });
    return { ok: false, error: "연동 설정 없음" };
  }
  const name = row.consultation_requests?.name?.trim();
  const contact = row.consultation_requests?.phone?.trim();
  if (!name || !contact) {
    await record({ office_error: "이름·번호 없음" });
    return { ok: false, error: "이름·번호 없음" };
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({
        requestId,
        name,
        contact,
        place: row.place,
        amount: row.amount,
        requestedAt: row.created_at,
        consentAt: row.consent_at,
        // certName(첫 자격증)은 예전 오피스 받는 쪽 호환용 — 새 오피스는 certNames 를 읽는다
        ...(row.place === "cert" ? { certNames: certs, certName: certs[0] } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; id?: string | number; code?: string } | null;
    if (!res.ok || !body?.ok) {
      const reason = `오피스 응답 ${res.status}${body?.code ? ` ${String(body.code).slice(0, 40)}` : ""}`;
      console.error("[point-use] 오피스 전송 거절", reason);
      await record({ office_error: reason });
      return { ok: false, error: reason };
    }
    await record({ office_sent_at: new Date().toISOString(), office_ref: body.id != null ? String(body.id) : null, office_error: null });
    return { ok: true };
  } catch (e) {
    const reason = e instanceof Error && e.name === "TimeoutError" ? "오피스 응답 없음(시간 초과)" : "오피스 연결 실패";
    console.error("[point-use] 오피스 전송 실패", e);
    await record({ office_error: reason });
    return { ok: false, error: reason };
  }
}

/**
 * 관리자가 취소(되돌림)한 신청을 오피스에도 알린다 — 오피스 문의의 "할인" 줄이 "취소됨 · 할인하지 않음"으로 바뀐다.
 * 오피스에 보낸 적이 있을 때만. 같은 알림을 여러 번 보내도 오피스는 한 번만 바꾼다. 결과는 office_cancel_sent_at / office_error.
 */
export async function cancelAtOffice(requestId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = createAdminSupabaseClient();
  if (!client) return { ok: false, error: "DB 연결 실패" };
  const { data } = await client
    .from("point_use_requests")
    .select("place, status, office_sent_at, office_error, office_cancel_sent_at")
    .eq("id", requestId)
    .maybeSingle();
  const row = data as {
    place: string;
    status: string;
    office_sent_at: string | null;
    office_error: string | null;
    office_cancel_sent_at: string | null;
  } | null;
  // 보낸 적이 있거나, 보내려다 실패한 흔적(office_error)이 있으면 알린다 — 시간 초과처럼 오피스가 받았는데 답만 못 받은 경우가 있다
  if (!row || row.status !== "cancelled" || (row.place !== "credit" && row.place !== "cert") || (!row.office_sent_at && !row.office_error)) {
    return { ok: false, error: "알릴 취소가 없음" };
  }
  if (row.office_cancel_sent_at) return { ok: true };
  const url = process.env.OFFICE_BARO_POINTS_URL;
  const secret = process.env.BARO_POINTS_WEBHOOK_SECRET;
  const done = async () => {
    await client.from("point_use_requests").update({ office_cancel_sent_at: new Date().toISOString(), office_error: null }).eq("id", requestId);
    return { ok: true as const };
  };
  const fail = async (reason: string) => {
    await client.from("point_use_requests").update({ office_error: reason }).eq("id", requestId);
    return { ok: false as const, error: reason };
  };
  if (!url || !secret) return fail("연동 설정 없음");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({ action: "cancel", requestId }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; code?: string } | null;
    // 오피스에 그 신청이 없음(들어간 적 없음 · 지워짐) — 할인 안내가 남아 있을 곳이 없으니 알림은 끝난 것으로 본다
    if (res.status === 404 && body?.code === "not_found") return done();
    if (!res.ok || !body?.ok) return fail(`오피스 취소 응답 ${res.status}${body?.code ? ` ${String(body.code).slice(0, 40)}` : ""}`);
    return done();
  } catch (e) {
    console.error("[point-use] 오피스 취소 알림 실패", e);
    return fail(e instanceof Error && e.name === "TimeoutError" ? "오피스 응답 없음(시간 초과)" : "오피스 연결 실패");
  }
}

function admin() {
  const client = createAdminSupabaseClient();
  if (!client) throw new Error("DB 에 연결하지 못했습니다.");
  return client;
}

type DbRow = {
  id: string;
  user_id: string;
  place: string;
  amount: number;
  status: string;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  consultation_request_id: string | null;
  office_sent_at?: string | null;
  office_error?: string | null;
  office_cancel_sent_at?: string | null;
  cert_name?: string | null;
  cert_names?: string[] | null;
};

/** 고른 자격증들 — cert_names(0125) 가 없으면 예전 칸 cert_name 한 개로 */
function certNamesOf(r: { cert_name?: string | null; cert_names?: string[] | null }): string[] {
  const list = (r.cert_names?.length ? r.cert_names : r.cert_name ? [r.cert_name] : []).map((v) => v.trim()).filter(Boolean);
  return [...new Set(list)];
}

function toRow(r: DbRow): PointUseRequestRow | null {
  if (!isUsePlaceId(r.place) || !isPointUseStatus(r.status)) return null;
  return {
    id: r.id,
    place: r.place,
    amount: Number(r.amount) || 0,
    status: r.status,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
    certNames: certNamesOf(r),
  };
}

/** 회원 사용 신청. 실패해도 던지지 않고 코드를 돌려준다(화면이 코드별 한국어 문구를 띄운다). */
export async function requestPointUse(input: {
  userId: string;
  place: UsePlaceId;
  amount: number;
  name: string;
  consentVersion: string;
  /** 자격증 발급비일 때 고른 자격증 */
  /** 자격증 발급비일 때 고른 자격증들(1~10개, 서버 액션이 목록 검사를 마친 값) */
  certNames?: string[];
}): Promise<{ ok: true; id: string } | { ok: false; code: PointUseErrorCode }> {
  const client = createAdminSupabaseClient();
  if (!client) return { ok: false, code: "unknown" };
  const { data, error } = await client.rpc("request_point_use", {
    p_user: input.userId,
    p_place: input.place,
    p_amount: input.amount,
    p_name: input.name,
    p_consent_version: input.consentVersion,
    p_cert_names: input.place === "cert" ? (input.certNames ?? null) : null,
  });
  if (error) {
    const code = pointUseErrorFromDb(error.message, error.code);
    if (code === "unknown") console.error("[point-use] 신청 실패", error.code, error.message);
    return { ok: false, code };
  }
  const id = typeof data === "string" ? data : "";
  if (!id) return { ok: false, code: "unknown" };
  // 오피스로 보내기는 회원 응답을 기다리게 하지 않는다(응답 뒤 실행). 실패해도 신청은 그대로 — 결과는 office_* 칸, 관리자 화면에서 다시 보내기
  after(() => forwardToOffice(id).then(() => undefined));
  return { ok: true, id };
}

/** 내 사용 신청(최근 순). 못 읽으면 빈 목록(내역 화면을 막지 않게). */
export async function listMyPointUseRequests(userId: string, limit = 20): Promise<PointUseRequestRow[]> {
  try {
    const { data, error } = await admin()
      .from("point_use_requests")
      .select("id, user_id, place, amount, status, created_at, decided_at, decided_by, consultation_request_id, cert_name, cert_names")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) {
      console.error("[point-use] 내 신청 조회 실패", error.message);
      return [];
    }
    return ((data ?? []) as DbRow[]).map(toRow).filter((r): r is PointUseRequestRow => r !== null);
  } catch (error) {
    console.error("[point-use] 내 신청 조회 실패", error);
    return [];
  }
}

/** 신청 id → 쓰는 곳 · 상태(내역 줄 이름용). */
export async function loadPointUseRequestsByIds(
  userId: string,
  ids: string[],
): Promise<Map<string, { place: UsePlaceId; status: PointUseStatus }>> {
  const map = new Map<string, { place: UsePlaceId; status: PointUseStatus }>();
  const uuids = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!uuids.length) return map;
  const { data } = await admin().from("point_use_requests").select("id, place, status").eq("user_id", userId).in("id", uuids);
  for (const r of (data ?? []) as { id: string; place: string; status: string }[]) {
    if (isUsePlaceId(r.place) && isPointUseStatus(r.status)) map.set(r.id, { place: r.place, status: r.status });
  }
  return map;
}

/** 관리자 목록에 싣는 처리 전 신청 수(오래된 순). 더 있으면 openTotal 로 알린다. */
export const ADMIN_OPEN_USE_REQUEST_LIMIT = 300;

/**
 * 관리자 목록: 처리 전 신청(오래된 순 — 먼저 온 것부터 처리, 최대 300건) + 최근 처리한 것. 못 읽으면 던진다(빈 목록이면 "없음"으로 잘못 보인다).
 * openTotal: 처리 전 전체 건수(300건을 넘어도 맞게 DB 에서 센다).
 */
export async function listAdminPointUseRequests(): Promise<{
  open: AdminPointUseRequestRow[];
  recent: AdminPointUseRequestRow[];
  openTotal: number;
  /** 처리 안 된 지 7일 · 30일 넘은 건수(0건 기준은 빠짐). 처리 전 목록이 오래된 순이라 잘려도 오래된 건은 다 들어 있다 */
  stale: StaleUseRequestAlert[];
}> {
  const db = admin();
  const cols = "id, user_id, place, amount, status, created_at, decided_at, decided_by, consultation_request_id, office_sent_at, office_error, office_cancel_sent_at, cert_name, cert_names";
  const [openRes, recentRes] = await Promise.all([
    db
      .from("point_use_requests")
      .select(cols, { count: "exact" })
      .eq("status", "requested")
      .order("created_at", { ascending: true })
      .limit(ADMIN_OPEN_USE_REQUEST_LIMIT),
    db.from("point_use_requests").select(cols).neq("status", "requested").order("decided_at", { ascending: false, nullsFirst: false }).limit(30),
  ]);
  if (openRes.error || recentRes.error) {
    throw new Error(`사용 신청을 불러오지 못했습니다: ${(openRes.error ?? recentRes.error)?.message ?? ""}`);
  }
  const rows = [...((openRes.data ?? []) as DbRow[]), ...((recentRes.data ?? []) as DbRow[])];
  const ids = [...new Set(rows.flatMap((r) => [r.user_id, r.decided_by]).filter((v): v is string => Boolean(v)))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data } = await db.from("profiles").select("id, name, email").in("id", ids);
    for (const p of (data ?? []) as { id: string; name: string | null; email: string | null }[]) {
      names.set(p.id, p.name || p.email || "(이름 없음)");
    }
  }
  const toAdmin = (r: DbRow): AdminPointUseRequestRow | null => {
    const base = toRow(r);
    if (!base) return null;
    return {
      ...base,
      userId: r.user_id,
      memberName: names.get(r.user_id) ?? "(탈퇴 회원)",
      decidedByName: r.decided_by ? (names.get(r.decided_by) ?? "(지워진 관리자)") : null,
      consultationRequestId: r.consultation_request_id,
      officeSentAt: r.office_sent_at ?? null,
      officeError: r.office_error ?? null,
      officeCancelSentAt: r.office_cancel_sent_at ?? null,
    };
  };
  const pick = (list: DbRow[]) => list.map(toAdmin).filter((r): r is AdminPointUseRequestRow => r !== null);
  const open = pick((openRes.data ?? []) as DbRow[]);
  return {
    open,
    recent: pick((recentRes.data ?? []) as DbRow[]),
    openTotal: Math.max(openRes.count ?? 0, open.length),
    stale: staleUseRequestAlerts(open.map((r) => r.createdAt), Date.now()),
  };
}

/** 관리자 처리: 사용 처리 · 취소(되돌림). 던지지 않고 이유를 돌려준다. */
export async function decidePointUse(input: {
  requestId: string;
  adminId: string;
  decision: "used" | "cancelled";
}): Promise<{ ok: true; duplicate: boolean } | { ok: false; error: string }> {
  const client = createAdminSupabaseClient();
  if (!client) return { ok: false, error: "DB 에 연결하지 못했습니다." };
  const { data, error } = await client.rpc("admin_decide_point_use", {
    p_request: input.requestId,
    p_admin: input.adminId,
    p_decision: input.decision,
  });
  if (error) {
    console.error("[point-use] 관리자 처리 실패", error.message);
    return { ok: false, error: adminPointUseErrorMessage(undefined) };
  }
  const res = (data ?? {}) as { ok?: boolean; error?: string; status?: string; duplicate?: boolean };
  if (!res.ok) return { ok: false, error: adminPointUseErrorMessage(res.error, res.status) };
  // 취소면 오피스에도 알린다(보냈거나 보내려 한 신청만). 관리자 처리라 기다린 뒤 답한다 — 새로고침한 화면이 "알리는 중"을 실패로 보이지 않게.
  // 실패는 office_error 에 남고 관리자 화면에 "취소 알리기" 단추가 뜬다
  if (input.decision === "cancelled") await cancelAtOffice(input.requestId);
  // 연결된 상담 줄(취업 컨설팅 목록의 "[바로취업_포인트]")도 사용 처리 → 상담 완료, 취소 → 취소로 맞춘다.
  // 포인트 처리는 이미 끝났으므로 실패해도 성공으로 두고 로그만(관리자는 취업 컨설팅에서 직접 바꿀 수 있다 — 처리된 신청이라 막히지 않는다).
  const synced = await syncConsultationForPointDecision(pointConsultationSyncStore(client, input.adminId), input.requestId, input.decision);
  if (!synced.ok) console.error("[point-use] 상담 줄 상태 맞추기 실패", input.requestId, synced.error);
  return { ok: true, duplicate: Boolean(res.duplicate) };
}

/** 포인트 사용 신청 ↔ 상담 줄 읽기 · 쓰기(service_role). 상담 상태를 바꿀 때 처리자 · 시각도 함께 남긴다(updateConsultationRequestStatus 와 같게). */
function pointConsultationSyncStore(
  client: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  adminId: string,
): PointConsultationSyncStore {
  return {
    linkedConsultationId: async (requestId) => {
      const { data, error } = await client.from("point_use_requests").select("consultation_request_id").eq("id", requestId).maybeSingle();
      return { id: (data as { consultation_request_id: string | null } | null)?.consultation_request_id ?? null, error: error?.message };
    },
    consultationsMentioning: async (requestId) => {
      const { data, error } = await client
        .from("consultation_requests")
        .select("id, topic")
        .ilike("topic", `%신청 번호 ${requestId}%`)
        .limit(5);
      return { rows: ((data ?? []) as { id: string; topic: string | null }[]).map((r) => ({ id: String(r.id), topic: r.topic })), error: error?.message };
    },
    updateStatus: async (consultationId, status) => {
      const { data, error } = await client
        .from("consultation_requests")
        .update({ status, handled_by: adminId, handled_at: new Date().toISOString() })
        .eq("id", consultationId)
        .select("id");
      return { updated: data?.length ?? 0, error: error?.message };
    },
  };
}
