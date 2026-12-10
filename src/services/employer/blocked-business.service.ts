// src/services/employer/blocked-business.service.ts
import "server-only";
import { cache } from "react";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { notifyOpsAfterResponse } from "@/services/ops-alert.service";

/**
 * 구직자가 "이 사장님 공고 안 보기"로 차단한 사업자(user_blocked_businesses, 0120). 설계 4-2.
 * 표는 RLS 정책 없이 서버(서비스 키)로만 읽고 쓴다. 차단은 사업자 기준이라 그 사장님의 새 공고도 함께 안 보인다.
 */

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

const EMPTY: ReadonlySet<string> = new Set();

/**
 * 이 회원이 차단한 사업자 id 모음. 손님 · 차단 없음이면 빈 모음.
 * 목록 · 추천 거르기에 쓰므로 읽기 실패는 빈 모음으로 넘긴다(차단 거르기 때문에 일자리 목록 전체가 깨지지 않게).
 * 대신 운영자에게 알린다(blocked-read-failed, 6시간에 한 번).
 * 한 요청 안에서는 한 번만 읽는다(React cache).
 */
export const getBlockedBusinessIds = cache(async (userId: string | null | undefined): Promise<ReadonlySet<string>> => {
  if (!userId) return EMPTY;
  try {
    const { data, error } = await admin().from("user_blocked_businesses").select("business_id").eq("user_id", userId).limit(1000);
    if (error) throw error;
    const rows = (data ?? []) as { business_id: string }[];
    return rows.length === 0 ? EMPTY : new Set(rows.map((r) => r.business_id));
  } catch (e) {
    console.error("[blocked-business] 차단 목록 읽기 실패", e);
    // 빈 목록으로 넘기면 차단한 사장님 공고가 다시 보이므로 운영자에게 알린다(6시간에 한 번).
    notifyOpsAfterResponse(
      "blocked-read-failed",
      "[바로취업] 차단한 사장님 목록(user_blocked_businesses)을 못 읽고 있어요. 차단한 공고가 구직자에게 다시 보일 수 있어요 — 서버 로그를 확인해 주세요.",
      6,
    );
    return EMPTY;
  }
});

export async function isBusinessBlockedByUser(userId: string, businessId: string): Promise<boolean> {
  return (await getBlockedBusinessIds(userId)).has(businessId);
}

export type BlockResult = { ok: true; businessId: string } | { ok: false; reason: "not_found" | "own_business" };

/** 공고로 그 사업자를 차단한다(사장님 직접 공고만). 이미 차단했으면 그대로 성공. */
export async function blockBusinessOfJob(userId: string, jobId: string): Promise<BlockResult> {
  const db = admin();
  const { data: job, error } = await db
    .from("jobs")
    .select("employer_business_id, owner_user_id, external_source")
    .eq("id", jobId)
    .maybeSingle();
  // 잘못된 id 형식(22P02)은 없는 공고로 본다.
  if (error && error.code !== "22P02") throw error;
  const j = job as { employer_business_id: string | null; owner_user_id: string | null; external_source: string | null } | null;
  if (!j || j.external_source !== EMPLOYER_SOURCE || !j.employer_business_id) return { ok: false, reason: "not_found" };
  if (j.owner_user_id === userId) return { ok: false, reason: "own_business" };
  const { error: insertError } = await db
    .from("user_blocked_businesses")
    .upsert({ user_id: userId, business_id: j.employer_business_id }, { onConflict: "user_id,business_id", ignoreDuplicates: true });
  if (insertError) throw insertError;
  return { ok: true, businessId: j.employer_business_id };
}

/** 차단 풀기. 풀 게 없었으면 false. */
export async function unblockBusiness(userId: string, businessId: string): Promise<boolean> {
  const { data, error } = await admin()
    .from("user_blocked_businesses")
    .delete()
    .eq("user_id", userId)
    .eq("business_id", businessId)
    .select("business_id");
  // 잘못된 id 형식은 풀 게 없는 것으로 본다.
  if (error && error.code !== "22P02") throw error;
  return (data ?? []).length > 0;
}

export interface BlockedBusinessItem {
  businessId: string;
  /** 사업자 상호. 사업자가 지워졌으면 비어 있다(cascade 로 차단도 같이 지워지므로 드묾). */
  businessName: string;
  blockedAt: string;
}

/** 관리 화면(/mypage/blocked) 목록. 최근 차단부터. */
export async function listBlockedBusinesses(userId: string): Promise<BlockedBusinessItem[]> {
  const db = admin();
  const { data, error } = await db
    .from("user_blocked_businesses")
    .select("business_id, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const rows = (data ?? []) as { business_id: string; created_at: string }[];
  if (rows.length === 0) return [];
  const names = new Map<string, string>();
  for (let i = 0; i < rows.length; i += 100) {
    const { data: biz, error: bizError } = await db
      .from("employer_businesses")
      .select("id, business_name")
      .in(
        "id",
        rows.slice(i, i + 100).map((r) => r.business_id),
      );
    if (bizError) throw bizError;
    for (const b of (biz ?? []) as { id: string; business_name: string }[]) names.set(b.id, b.business_name);
  }
  return rows.map((r) => ({ businessId: r.business_id, businessName: names.get(r.business_id) ?? "", blockedAt: r.created_at }));
}

/**
 * 지도 공고 줄(DB 함수 job_map_list · job_map_groups)은 사업자 id 를 싣지 않는다(검색 DB 함수는 그대로 둔다, 설계 4-2).
 * 받은 공고 id 중 사장님 직접 공고의 사업자 id 를 따로 찾아 준다(공용 정보 — 회원마다 다르지 않아 응답 캐시에 그대로 둬도 된다).
 */
export async function employerBusinessIdsOf(jobIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(jobIds)].filter(Boolean);
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin()
      .from("jobs")
      .select("id, employer_business_id")
      .in("id", ids.slice(i, i + 100))
      .eq("external_source", EMPLOYER_SOURCE)
      .not("employer_business_id", "is", null);
    if (error) throw error;
    for (const r of (data ?? []) as { id: string; employer_business_id: string }[]) out.set(String(r.id), r.employer_business_id);
  }
  return out;
}
