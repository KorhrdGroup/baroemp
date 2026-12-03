import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fail, ok, type MetricResult } from "@/lib/stats/metrics";
import { STATS_THRESHOLDS } from "@/lib/stats/thresholds";
import { DAY_MS } from "@/lib/utils/kst-time";

/**
 * 자격증별 공고 수 · 평균 월급 (통계 > 영업 탭의 "영업 기회" 표).
 * 공고 6만 건을 화면 열 때마다 세면 느려서, 매일 새벽 크론(refresh-stats)이
 * DB 함수 refresh_cert_demand(0096)로 cert_demand_daily 표에 미리 세어 둔다.
 */

export interface CertDemandRow {
  name: string;
  openJobs: number;
  avgMonthlySalary: number | null;
  refreshedAt: string;
}

/**
 * 서버에서 부르는 DB 함수는 8초 시간 제한이 있어(공고 8만 건 × 자격 15개를 한 번에 세면 넘는다)
 * 자격을 몇 개씩 나눠 센다. 4개에 약 1.7초(12-03 실측) → 3개씩.
 */
const BATCH_SIZE = 3;

export async function refreshCertDemand(): Promise<{ ok: boolean; updated: number; error?: string }> {
  const client = createAdminSupabaseClient();
  if (!client) return { ok: false, updated: 0, error: "Supabase 관리자 키가 설정되지 않았습니다." };

  const namesRes = await client.rpc("cert_demand_names");
  if (namesRes.error) {
    console.error("[cert-demand] names failed", namesRes.error);
    return { ok: false, updated: 0, error: namesRes.error.message };
  }
  const names = ((namesRes.data ?? []) as { name: string }[]).map((r) => r.name);

  let updated = 0;
  const errors: string[] = [];
  for (let i = 0; i < names.length; i += BATCH_SIZE) {
    const batch = names.slice(i, i + BATCH_SIZE);
    const { data, error } = await client.rpc("refresh_cert_demand_batch", { p_names: batch });
    if (error) {
      console.error("[cert-demand] batch failed", batch, error);
      errors.push(error.message);
      continue; // 한 묶음이 실패해도 나머지는 센다. 실패한 이름은 예전 숫자가 남는다.
    }
    updated += Number(data ?? 0);
  }
  // 직업에서 빠진 자격만 지운다. 이름 목록이 비었으면(조회 이상) 표를 비우지 않는다.
  if (names.length > 0 && errors.length === 0) {
    const { error } = await client.rpc("prune_cert_demand", { p_keep: names });
    if (error) {
      console.error("[cert-demand] prune failed", error);
      errors.push(error.message);
    }
  }
  return errors.length > 0 ? { ok: false, updated, error: errors.join(" / ") } : { ok: true, updated };
}

type Row = { name: string; open_jobs: number; avg_monthly_salary: number | null; refreshed_at: string };

/** stale = 표가 비었거나, 가장 오래 안 센 자격이 certDemandStaleDays 일을 넘음(한 묶음만 계속 실패해도 알 수 있게) */
export async function getCertDemand(now: Date = new Date()): Promise<MetricResult<{ rows: CertDemandRow[]; stale: boolean }>> {
  const client = createAdminSupabaseClient();
  if (!client) return fail("Supabase 관리자 키가 설정되지 않았습니다.");
  const { data, error } = await client
    .from("cert_demand_daily")
    .select("name, open_jobs, avg_monthly_salary, refreshed_at")
    .order("open_jobs", { ascending: false });
  if (error) {
    console.error("[cert-demand] read failed", error);
    return fail("자격증 공고 수를 불러오지 못했습니다.");
  }
  const rows = ((data ?? []) as Row[]).map((r) => ({
    name: r.name,
    openJobs: Number(r.open_jobs),
    avgMonthlySalary: r.avg_monthly_salary === null ? null : Number(r.avg_monthly_salary),
    refreshedAt: r.refreshed_at,
  }));
  const oldest = rows.reduce((min, r) => Math.min(min, Date.parse(r.refreshedAt) || 0), Number.POSITIVE_INFINITY);
  const stale = rows.length === 0 || now.getTime() - oldest > STATS_THRESHOLDS.certDemandStaleDays * DAY_MS;
  return ok({ rows, stale });
}
