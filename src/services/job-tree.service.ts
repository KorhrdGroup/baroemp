import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";

/*
  관리자 > 시각화 > 공고 현황. DB 함수(0083 admin_job_tree)가 모집 중 공고를 출처 × 직종 묶음 × 지역으로 센다.
*/

export interface JobTreeCell {
  source: string;
  category: string;
  region: string;
  n: number;
}

export async function getJobTree(): Promise<JobTreeCell[]> {
  if (!(await requireAdmin())) throw new Error("관리자만 볼 수 있습니다.");
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  const { data, error } = await admin.rpc("admin_job_tree");
  if (error) throw new Error(`공고 현황 집계 실패: ${error.message}`);
  return ((data ?? []) as { source: string; category: string; region: string; n: number | string }[]).map((r) => ({
    source: r.source,
    category: r.category,
    region: r.region,
    n: Number(r.n),
  }));
}
