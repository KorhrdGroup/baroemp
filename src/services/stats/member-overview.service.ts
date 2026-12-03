import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fail, ok, type CohortMetric, type FunnelMetric, type KpiMetric, type MetricResult } from "@/lib/stats/metrics";
import { percentOf } from "@/lib/stats/judge";
import { worstDropIndex } from "@/lib/stats/funnel";
import type { SummaryCandidate } from "@/lib/stats/sentences";
import { FUNNEL_STEP_LABELS } from "@/lib/stats/labels";
import { STATS_THRESHOLDS } from "@/lib/stats/thresholds";
import { rpcRange, statsPeriod } from "./period";
import { kpiSentence } from "./kpi-sentence";

/**
 * 통계 > 회원 구성 탭 윗부분(요약 · 숫자 카드 · 단계 · 재방문).
 * 집계는 DB 함수(0095)가 하고, 여기서는 화면용 지표 객체로 바꾸기만 한다.
 */

export interface MemberOverview {
  summary: SummaryCandidate[];
  kpis: MetricResult<KpiMetric[]>;
  funnel: MetricResult<FunnelMetric>;
  retention: MetricResult<CohortMetric>;
  /** 단계 표의 바탕 인원(기간 안 가입자). 적으면 화면에 안내 */
  cohortSize: number;
}

const KPI_DEFS: { key: string; label: string; unit: string; note?: string }[] = [
  { key: "signups", label: "새로 가입", unit: "명" },
  { key: "assessment_completed", label: "진단 끝까지 한 사람", unit: "명" },
  // 단계 표 · 이용 패턴의 "상담 신청"은 회원만 세서 이 숫자와 다를 수 있다.
  { key: "consultations", label: "상담 신청", unit: "건", note: "비회원 신청 포함" },
  { key: "active_members", label: "활동한 회원", unit: "명" },
];

type OverviewRow = { metric: string; value: number };
type FunnelRow = { step: string; step_order: number; people: number };
type RetentionRow = {
  week_start: string;
  signups: number;
  back_w1: number;
  back_w4: number;
  w1_ready: boolean;
  w4_ready: boolean;
};

function toMap(rows: OverviewRow[] | null): Map<string, number> {
  return new Map((rows ?? []).map((r) => [r.metric, Number(r.value)]));
}

/** "2026-11-30" → "11월 5주" */
function weekLabel(isoDate: string): string {
  const [, m, d] = isoDate.split("-").map(Number);
  return `${m}월 ${Math.ceil(d / 7)}주`;
}

export async function getMemberOverview(days: number): Promise<MemberOverview> {
  const client = createAdminSupabaseClient();
  if (!client) {
    const msg = "Supabase 관리자 키가 설정되지 않았습니다.";
    return { summary: [], kpis: fail(msg), funnel: fail(msg), retention: fail(msg), cohortSize: 0 };
  }
  const period = statsPeriod(days);

  const [cur, prev, funnelRes, retentionRes] = await Promise.all([
    client.rpc("admin_stats_overview", rpcRange(period.since, period.until)),
    client.rpc("admin_stats_overview", rpcRange(period.prevSince, period.prevUntil)),
    client.rpc("admin_stats_funnel", rpcRange(period.since, period.until)),
    client.rpc("admin_stats_retention", { p_weeks: STATS_THRESHOLDS.retentionWeeks }),
  ]);

  const summary: SummaryCandidate[] = [];

  let kpis: MetricResult<KpiMetric[]>;
  if (cur.error) {
    kpis = fail(cur.error.message);
  } else {
    const now = toMap(cur.data as OverviewRow[]);
    const before = prev.error ? null : toMap(prev.data as OverviewRow[]);
    const items: KpiMetric[] = KPI_DEFS.map((d) => ({
      key: d.key,
      label: d.label,
      unit: d.unit,
      current: now.get(d.key) ?? 0,
      previous: before ? (before.get(d.key) ?? 0) : null,
      goodWhen: "up",
      note: d.note,
    }));
    kpis = ok(items);
    for (const item of items) {
      const sentence = kpiSentence(item, `직전 ${days}일`);
      if (sentence) summary.push(sentence);
    }
  }

  let funnel: MetricResult<FunnelMetric>;
  let cohortSize = 0;
  if (funnelRes.error) {
    funnel = fail(funnelRes.error.message);
  } else {
    const rows = [...((funnelRes.data ?? []) as FunnelRow[])].sort((a, b) => a.step_order - b.step_order);
    const steps = rows.map((r) => ({ label: FUNNEL_STEP_LABELS[r.step] ?? r.step, count: Number(r.people) }));
    cohortSize = steps[0]?.count ?? 0;
    funnel = ok({ steps });
    const worst = worstDropIndex(steps);
    if (worst > 0) {
      const from = steps[worst - 1];
      const to = steps[worst];
      summary.push({
        text: `${from.label}까지 간 ${from.count}명 중 ${to.label}까지 간 사람은 ${to.count}명이에요. 가장 많이 빠지는 단계예요.`,
        severity: "bad",
        magnitude: 100 - percentOf(to.count, from.count),
        sampleSize: from.count,
        icon: "alert",
      });
    }
  }

  let retention: MetricResult<CohortMetric>;
  if (retentionRes.error) {
    retention = fail(retentionRes.error.message);
  } else {
    const rows = ((retentionRes.data ?? []) as RetentionRow[]).map((r) => {
      const size = Number(r.signups);
      return {
        label: weekLabel(r.week_start),
        size,
        rates: [
          r.w1_ready ? percentOf(Number(r.back_w1), size) : null,
          r.w4_ready ? percentOf(Number(r.back_w4), size) : null,
        ],
      };
    });
    retention = ok({ columns: ["1주 뒤", "4주 뒤"], rows: rows.reverse() });
  }

  return { summary, kpis, funnel, retention, cohortSize };
}

