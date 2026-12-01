import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";
import { REGION_LABELS } from "@/lib/labels";

/*
  관리자 > 시각화 > 관심 키워드. DB 함수(0082)가 최근 N일 활동 기록에서 종류별로 센다.
  - search: 공고 검색어 · occupation: 본 공고 직종 · region: 본 공고 지역 · support: 본 지원금
*/

export type InterestKind = "search" | "occupation" | "region" | "support";

export interface InterestKeyword {
  kind: InterestKind;
  key: string;
  label: string;
  hits: number;
  people: number;
}

interface Row {
  kind: string;
  key: string;
  label: string | null;
  hits: number | string;
  people: number | string;
}

const KINDS = new Set<InterestKind>(["search", "occupation", "region", "support"]);

function toKeyword(r: Row): InterestKeyword | null {
  if (!KINDS.has(r.kind as InterestKind)) return null;
  const kind = r.kind as InterestKind;
  const raw = r.label ?? r.key;
  const label = kind === "region" ? (REGION_LABELS[r.key as keyof typeof REGION_LABELS] ?? raw) : raw;
  return { kind, key: r.key, label, hits: Number(r.hits), people: Number(r.people) };
}

function clampDays(days: number): number {
  return [7, 30, 90].includes(days) ? days : 30;
}

async function adminClient() {
  if (!(await requireAdmin())) throw new Error("관리자만 볼 수 있습니다.");
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  return admin;
}

export async function getInterestKeywords(days: number): Promise<InterestKeyword[]> {
  const admin = await adminClient();
  const { data, error } = await admin.rpc("admin_interest_keywords", { p_days: clampDays(days) });
  if (error) throw new Error(`관심 키워드 집계 실패: ${error.message}`);
  return ((data ?? []) as Row[]).map(toKeyword).filter((k): k is InterestKeyword => k !== null);
}

export async function getInterestRelated(days: number, kind: InterestKind, key: string): Promise<InterestKeyword[]> {
  if (!KINDS.has(kind) || !key || key.length > 300) return [];
  const admin = await adminClient();
  const { data, error } = await admin.rpc("admin_interest_related", { p_days: clampDays(days), p_kind: kind, p_key: key });
  if (error) throw new Error(`연결 키워드 집계 실패: ${error.message}`);
  return ((data ?? []) as Row[]).map(toKeyword).filter((k): k is InterestKeyword => k !== null);
}
