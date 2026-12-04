import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";
import { classifyUpsell, upsellSegments, type UpsellMember, type UpsellRow, type UpsellSegmentInfo } from "@/lib/upsell/classify";
import { listSalesProducts } from "./sales-products.service";

export { TRAINING_LABELS, type UpsellMember, type UpsellSegment, type UpsellSegmentInfo } from "@/lib/upsell/classify";

/*
  관리자 > 업셀링 분류. 회원마다 "다음에 무엇을 제안할지" 한 묶음으로 나눈다.
  근거: AI 직업진단 필수 2문항(교육 의향 단계 · 취업 희망 시기, 0086) + 최근 진단 1순위 직업의 필요 자격 vs 보유 자격.
  필수 문항 전에 진단한 회원은 진단의 "교육/자격 준비 의향" 성향 점수로 추정하고 화면에 "추정"으로 표시한다.
  2026-12-04 이사님 요청 6번: 묶음은 관리자 > 권할 상품에 등록한 상품 기준(상품마다 "○○ 대상" + 공고만 연결 · 해당 없음 · 분류 전).
*/

const PAGE = 1000;

export async function getUpsellMembers(): Promise<{ members: UpsellMember[]; segments: UpsellSegmentInfo[] }> {
  // 회원 명단이 실리는 화면이라 레이아웃과 별도로 여기서도 관리자인지 다시 본다.
  if (!(await requireAdmin())) throw new Error("관리자만 볼 수 있습니다.");
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  const rows: UpsellRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.rpc("admin_upsell_members").range(from, from + PAGE - 1);
    if (error) throw new Error(`업셀링 분류 집계 실패: ${error.message}`);
    rows.push(...((data ?? []) as UpsellRow[]));
    if (!data || data.length < PAGE) break;
  }
  // 학력은 업셀링 집계 함수에 없어 따로 붙인다(상품 조건 "고졸 이상" 등 비교용).
  const education = new Map<string, string | null>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("career_profiles")
      .select("user_id, education_level")
      .not("education_level", "is", null)
      .order("user_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`학력 조회 실패: ${error.message}`);
    for (const r of data ?? []) education.set(String(r.user_id), (r.education_level as string | null) ?? null);
    if (!data || data.length < PAGE) break;
  }
  const products = await listSalesProducts({ activeOnly: true });
  return {
    members: rows.map((r) => classifyUpsell({ ...r, education_level: education.get(r.id) ?? null }, products)),
    segments: upsellSegments(products),
  };
}
