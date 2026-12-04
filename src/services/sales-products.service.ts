import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { Funding, MinEducation, SalesProduct } from "@/lib/products/match";

/**
 * 권할 상품(sales_products, 0109). 관리자 > 권할 상품에서 등록하고,
 * 영업 리드 · 업셀링 분류 · 회원 상세가 읽어 회원 조건과 맞춘다(src/lib/products/match.ts).
 */

type Row = {
  id: string;
  name: string;
  summary: string;
  linked_occupations: string[] | null;
  min_education: MinEducation;
  required_qualifications: string[] | null;
  excluded_qualifications: string[] | null;
  requires_existing_student: boolean;
  duration_note: string;
  price_note: string;
  funding: Funding;
  funding_note: string;
  sort_order: number;
  active: boolean;
};

const COLUMNS =
  "id, name, summary, linked_occupations, min_education, required_qualifications, excluded_qualifications, requires_existing_student, duration_note, price_note, funding, funding_note, sort_order, active";

function toProduct(r: Row): SalesProduct {
  return {
    id: r.id,
    name: r.name,
    summary: r.summary ?? "",
    linkedOccupations: r.linked_occupations ?? [],
    minEducation: r.min_education,
    requiredQualifications: r.required_qualifications ?? [],
    excludedQualifications: r.excluded_qualifications ?? [],
    requiresExistingStudent: Boolean(r.requires_existing_student),
    durationNote: r.duration_note ?? "",
    priceNote: r.price_note ?? "",
    funding: r.funding,
    fundingNote: r.funding_note ?? "",
    sortOrder: r.sort_order,
    active: Boolean(r.active),
  };
}

/** 상품 목록. 못 불러오면 던진다(빈 목록이면 "권할 상품 없음"으로 잘못 보인다). */
export async function listSalesProducts(opts: { activeOnly?: boolean } = {}): Promise<SalesProduct[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  let q = admin.from("sales_products").select(COLUMNS).order("sort_order").order("name");
  if (opts.activeOnly) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw new Error(`권할 상품 조회 실패: ${error.message}`);
  return ((data ?? []) as Row[]).map(toProduct);
}

export interface SalesProductInput {
  id?: string;
  name: string;
  summary: string;
  linkedOccupations: string[];
  minEducation: MinEducation;
  requiredQualifications: string[];
  excludedQualifications: string[];
  requiresExistingStudent: boolean;
  durationNote: string;
  priceNote: string;
  funding: Funding;
  fundingNote: string;
  sortOrder: number;
  active: boolean;
}

/** 새로 만들거나 고친다. 권한 확인은 부르는 Server Action 이 한다. */
export async function saveSalesProduct(input: SalesProductInput, adminUserId: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { ok: false, error: "DB 에 연결하지 못했습니다." };
  const row = {
    name: input.name,
    summary: input.summary,
    linked_occupations: input.linkedOccupations,
    min_education: input.minEducation,
    required_qualifications: input.requiredQualifications,
    excluded_qualifications: input.excludedQualifications,
    requires_existing_student: input.requiresExistingStudent,
    duration_note: input.durationNote,
    price_note: input.priceNote,
    funding: input.funding,
    funding_note: input.fundingNote,
    sort_order: input.sortOrder,
    active: input.active,
    updated_by: adminUserId,
  };
  const res = input.id
    ? await admin.from("sales_products").update(row).eq("id", input.id).select("id")
    : await admin.from("sales_products").insert(row).select("id");
  if (res.error) {
    if (res.error.code === "23505") return { ok: false, error: "같은 이름의 상품이 이미 있습니다." };
    return { ok: false, error: `저장하지 못했습니다: ${res.error.message}` };
  }
  if (!res.data || res.data.length === 0) return { ok: false, error: "상품을 찾지 못했습니다(다른 관리자가 지웠을 수 있어요)." };
  return { ok: true };
}

/** 연결 직업 고르기용: 공개된 직업 이름 전부(이름 순). */
export async function listOccupationNames(): Promise<string[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];
  const { data, error } = await admin.from("occupations").select("name").eq("status", "published").order("name");
  if (error) {
    console.error("[sales-products] occupations", error.message);
    return [];
  }
  return [...new Set((data ?? []).map((r) => String(r.name)))];
}
