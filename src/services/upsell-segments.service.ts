import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";
import { classifyUpsell, type UpsellMember, type UpsellRow } from "@/lib/upsell/classify";

export { TRAINING_LABELS, UPSELL_SEGMENTS, type UpsellMember, type UpsellSegment } from "@/lib/upsell/classify";

/*
  관리자 > 업셀링 분류. 회원마다 "다음에 무엇을 제안할지" 한 묶음으로 나눈다.
  근거: AI 직업진단 필수 2문항(교육 의향 단계 · 취업 희망 시기, 0086) + 최근 진단 1순위 직업의 필요 자격 vs 보유 자격.
  필수 문항 전에 진단한 회원은 진단의 "교육/자격 준비 의향" 성향 점수로 추정하고 화면에 "추정"으로 표시한다.
*/

const PAGE = 1000;

export async function getUpsellMembers(): Promise<UpsellMember[]> {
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
  return rows.map(classifyUpsell);
}
