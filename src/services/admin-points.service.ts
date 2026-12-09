import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { ADMIN_POINT_LABELS, POINT_NAME, POINT_NAME_OBJ, formatPoints } from "@/lib/points/labels";
import { POINT_USE_REASONS, pointUseLedgerLabel } from "@/lib/points/use-places";
import { loadPointUseRequestsByIds } from "@/services/point-use.service";

/*
  관리자 > 포인트 관리 (이사님 요청 19 · 20 · 21번, DB 0107_admin_point_adjust).
  - 합계 · 회원별 잔액은 DB 함수(admin_point_totals · admin_point_members)가 sum 으로 세어 온다
    → 장부 줄이 늘어도 1,000줄 조회 상한에 걸리지 않는다.
  - 지급 · 차감은 DB 함수 admin_adjust_points 하나로만 한다(사유 필수 · 잔액 음수 금지 · 두 번 눌러도 한 번 · 처리자 기록).
  - 합계 · 목록은 테스트 계정과 직원 · 관리자 계정을 뺀다(다른 통계와 같은 기준).
*/

export interface AdminPointTotals {
  /** 쌓인 총액(활동 적립 + 관리자 지급) */
  earned: number;
  /** 그중 관리자가 직접 지급한 양 */
  adminGranted: number;
  /** 쓰인 총액(할인 사용 등. 관리자 차감은 따로) */
  used: number;
  /** 관리자가 차감한 양 */
  adminDeducted: number;
  /** 쓰지 않고 기한이 지나 사라진 양 */
  expired: number;
  /** 지금 쓸 수 있는 잔액 합계 */
  balance: number;
  membersWithPoints: number;
  membersWithBalance: number;
}

export interface AdminPointMember {
  userId: string;
  name: string;
  phone: string | null;
  email: string | null;
  isTest: boolean;
  /** 포인트용 휴대폰 인증을 마쳤는지(인증 전이면 활동 적립은 안 쌓인다) */
  verified: boolean;
  balance: number;
  earned: number;
  spent: number;
  expired: number;
  lastAt: string | null;
}

export interface AdminPointLedgerRow {
  id: string;
  amount: number;
  reason: string;
  /** 사유 이름(적립 규칙 이름 · 관리자 지급/차감) */
  label: string;
  /** 관리자가 적은 사유(관리자 지급 · 차감 줄만) */
  memo: string | null;
  remaining: number;
  expiresAt: string | null;
  /** 기한이 지났는지(불러온 시각 기준) */
  expired: boolean;
  createdAt: string;
  /** 처리한 관리자 이름(관리자 지급 · 차감 줄만) */
  createdByName: string | null;
}

export type AdjustPointsResult =
  | { ok: true; balance: number; duplicate: boolean }
  | { ok: false; error: string };

/** 한 회원 상세에서 불러오는 장부 줄 수(최근 순). 출석 · 지원이 1년 내내 쌓여도 넘지 않을 만큼. */
export const ADMIN_POINT_LEDGER_LIMIT = 1000;

function admin() {
  const client = createAdminSupabaseClient();
  if (!client) throw new Error("DB 에 연결하지 못했습니다.");
  return client;
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export async function getAdminPointTotals(): Promise<AdminPointTotals> {
  const { data, error } = await admin().rpc("admin_point_totals");
  if (error) throw new Error(`${POINT_NAME} 합계를 불러오지 못했습니다: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  return {
    earned: num(row?.earned),
    adminGranted: num(row?.admin_granted),
    used: num(row?.used),
    adminDeducted: num(row?.admin_deducted),
    expired: num(row?.expired),
    balance: num(row?.balance),
    membersWithPoints: num(row?.members_with_points),
    membersWithBalance: num(row?.members_with_balance),
  };
}

function toMember(r: Record<string, unknown>): AdminPointMember {
  return {
    userId: String(r.user_id),
    name: (r.name as string | null) || "(이름 없음)",
    phone: (r.phone as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    isTest: Boolean(r.is_test),
    verified: Boolean(r.verified),
    balance: num(r.balance),
    earned: num(r.earned),
    spent: num(r.spent),
    expired: num(r.expired),
    lastAt: (r.last_at as string | null) ?? null,
  };
}

/** 회원별 잔액 목록. query 가 있으면 이름 · 전화번호로 일반 회원 전체에서 찾는다(포인트 0 인 회원 포함). */
export async function listAdminPointMembers(input: {
  query?: string;
  page: number;
  pageSize: number;
}): Promise<{ items: AdminPointMember[]; total: number }> {
  const query = (input.query ?? "").trim().slice(0, 50);
  const { data, error } = await admin().rpc("admin_point_members", {
    p_query: query,
    p_user: null,
    p_limit: input.pageSize,
    p_offset: (Math.max(1, input.page) - 1) * input.pageSize,
  });
  if (error) throw new Error(`회원별 ${POINT_NAME_OBJ} 불러오지 못했습니다: ${error.message}`);
  const rows = (data ?? []) as Record<string, unknown>[];
  return { items: rows.map(toMember), total: rows.length ? num(rows[0].total_count) : 0 };
}

/** 한 회원의 요약과 장부(최근 순). 일반 회원(USER)이 아니면 null. */
export async function getAdminPointMember(
  userId: string,
): Promise<{ member: AdminPointMember; ledger: AdminPointLedgerRow[]; truncated: boolean } | null> {
  const db = admin();
  const [memberRes, ledgerRes, rulesRes] = await Promise.all([
    db.rpc("admin_point_members", { p_query: "", p_user: userId, p_limit: 1, p_offset: 0 }),
    db
      .from("point_ledger")
      .select("id, amount, reason, memo, remaining, expires_at, created_at, created_by, ref_key")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(ADMIN_POINT_LEDGER_LIMIT),
    db.from("point_rules").select("reason, label"),
  ]);
  if (memberRes.error) throw new Error(`회원 ${POINT_NAME_OBJ} 불러오지 못했습니다: ${memberRes.error.message}`);
  if (ledgerRes.error) throw new Error(`${POINT_NAME} 내역을 불러오지 못했습니다: ${ledgerRes.error.message}`);
  const memberRow = ((memberRes.data ?? []) as Record<string, unknown>[])[0];
  if (!memberRow) return null;

  const rows = (ledgerRes.data ?? []) as {
    id: string;
    amount: number;
    reason: string;
    memo: string | null;
    remaining: number;
    expires_at: string | null;
    created_at: string;
    created_by: string | null;
    ref_key: string | null;
  }[];
  const labelOf = new Map(((rulesRes.data ?? []) as { reason: string; label: string }[]).map((r) => [r.reason, r.label]));

  // 처리한 관리자 이름(관리자 지급 · 차감 줄에만 있다).
  const adminIds = [...new Set(rows.map((r) => r.created_by).filter((id): id is string => Boolean(id)))];
  const adminNames = new Map<string, string>();
  if (adminIds.length) {
    const { data } = await db.from("profiles").select("id, name, email").in("id", adminIds);
    for (const p of (data ?? []) as { id: string; name: string | null; email: string | null }[]) {
      adminNames.set(p.id, p.name || p.email || "관리자");
    }
  }

  // 사용 신청 줄(잠금 · 되돌림)은 신청 상태에 따라 이름을 바꾼다(회원 화면 points.service 와 같은 방식) — 취소된 신청이 "상담 후 차감"으로 보이지 않게
  const useIds = rows
    .filter((r) => r.reason === POINT_USE_REASONS.request || r.reason === POINT_USE_REASONS.cancel)
    .map((r) => r.ref_key ?? "");
  const useOf: Awaited<ReturnType<typeof loadPointUseRequestsByIds>> = useIds.length
    ? await loadPointUseRequestsByIds(userId, useIds).catch(() => new Map())
    : new Map();

  const now = Date.now();
  return {
    member: toMember(memberRow),
    truncated: rows.length >= ADMIN_POINT_LEDGER_LIMIT,
    ledger: rows.map((r) => ({
      id: r.id,
      amount: r.amount,
      reason: r.reason,
      label: ADMIN_POINT_LABELS[r.reason] ?? labelOf.get(r.reason) ?? pointUseLedgerLabel(r.reason, useOf.get(r.ref_key ?? "")?.place, useOf.get(r.ref_key ?? "")?.status) ?? r.reason,
      memo: r.memo,
      remaining: r.remaining,
      expiresAt: r.expires_at,
      expired: r.expires_at ? Date.parse(r.expires_at) <= now : false,
      createdAt: r.created_at,
      createdByName: r.created_by ? (adminNames.get(r.created_by) ?? "(지워진 관리자)") : null,
    })),
  };
}

const ADJUST_ERRORS: Record<string, string> = {
  invalid_amount: "금액을 다시 확인해주세요. (0이 아닌 1,000만 이하 정수)",
  memo_required: "사유를 적어주세요.",
  memo_too_long: "사유는 200자 안으로 적어주세요.",
  not_admin: "관리자 계정만 처리할 수 있습니다.",
  not_member: "일반 회원에게만 지급 · 차감할 수 있습니다.",
  invalid_request: "요청이 올바르지 않습니다. 화면을 새로고침한 뒤 다시 시도해주세요.",
};

/** 관리자 지급(+) · 차감(-). 실패해도 던지지 않고 이유를 돌려준다. */
export async function adjustPoints(input: {
  userId: string;
  amount: number;
  memo: string;
  adminId: string;
  requestId: string;
}): Promise<AdjustPointsResult> {
  const client = createAdminSupabaseClient();
  if (!client) return { ok: false, error: "DB 에 연결하지 못했습니다." };
  const { data, error } = await client.rpc("admin_adjust_points", {
    p_user: input.userId,
    p_amount: input.amount,
    p_memo: input.memo,
    p_admin: input.adminId,
    p_request_id: input.requestId,
  });
  if (error) {
    console.error("[admin-points] 지급 · 차감 실패", error.message);
    return { ok: false, error: `처리하지 못했습니다: ${error.message}` };
  }
  const res = (data ?? {}) as { ok?: boolean; error?: string; balance?: number; duplicate?: boolean };
  if (!res.ok) {
    if (res.error === "insufficient") {
      return {
        ok: false,
        error: `잔액보다 많이 차감할 수 없습니다. (지금 잔액 ${formatPoints(num(res.balance))})`,
      };
    }
    return { ok: false, error: ADJUST_ERRORS[res.error ?? ""] ?? "처리하지 못했습니다." };
  }
  return { ok: true, balance: num(res.balance), duplicate: Boolean(res.duplicate) };
}
