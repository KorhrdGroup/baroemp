import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  fail,
  ok,
  type DistributionMetric,
  type FillRateMetric,
  type KpiMetric,
  type MetricResult,
  type RankTableMetric,
} from "@/lib/stats/metrics";
import { percentOf } from "@/lib/stats/judge";
import type { SummaryCandidate } from "@/lib/stats/sentences";
import { channelLabel, FILL_RATE_LABELS } from "@/lib/stats/labels";
import { STATS_THRESHOLDS } from "@/lib/stats/thresholds";
import { getSalesLeads } from "@/services/sales-leads.service";
import { getCertDemand } from "./cert-demand.service";
import { buildOpportunities } from "./sales-opportunities";
import { rpcRange, statsPeriod } from "./period";
import { kpiSentence } from "./kpi-sentence";

/**
 * 통계 > 영업 탭. 집계는 DB 함수(0096 · 0097)와 영업 리드 서비스가 하고,
 * 여기서는 화면용 지표 객체 · 요약 후보 문장으로 바꾸기만 한다.
 */

export interface SalesStats {
  summary: SummaryCandidate[];
  opportunities: MetricResult<RankTableMetric>;
  /** 공고 수 표 아래 한 줄: 비었거나 오래됨 → "매일 새벽 6시에 다시 셉니다", 못 읽음 → 실패 안내. 정상이면 null */
  demandNote: string | null;
  speed: MetricResult<KpiMetric[]>;
  grades: MetricResult<DistributionMetric>;
  channels: MetricResult<RankTableMetric>;
  fill: MetricResult<FillRateMetric>;
}

type SpeedRow = { handled: number; median_hours: number | null; waiting_over: number };
type ChannelRow = { channel: string; visitors: number; signups: number; completed: number; consultations: number };
type FillRow = { item: string; filled: number; total: number };

const GRADE_LABELS: Record<string, string> = { A: "A 높음", B: "B 보통", C: "C 낮음", D: "D 아주 낮음" };
const GRADES = ["A", "B", "C", "D"] as const;

const CHANNEL_COLUMNS: RankTableMetric["columns"] = [
  { key: "channel", label: "들어온 경로" },
  { key: "visitors", label: "방문", align: "right" },
  { key: "signups", label: "가입", align: "right" },
  { key: "completed", label: "진단 끝", align: "right" },
  { key: "consultations", label: "상담", align: "right", emphasis: true },
];

/** 11, 18 → "11명 · 61%" */
function withShare(n: number, base: number): string {
  return base > 0 ? `${n}명 · ${percentOf(n, base)}%` : `${n}명`;
}

export async function getSalesStats(days: number): Promise<SalesStats> {
  const client = createAdminSupabaseClient();
  if (!client) {
    const msg = "Supabase 관리자 키가 설정되지 않았습니다.";
    return {
      summary: [],
      opportunities: fail(msg),
      demandNote: null,
      speed: fail(msg),
      grades: fail(msg),
      channels: fail(msg),
      fill: fail(msg),
    };
  }
  const period = statsPeriod(days);
  const waitHours = STATS_THRESHOLDS.consultationWaitHours;

  const [leads, demand, speedCur, speedPrev, channelRes, fillRes, gradeRes] = await Promise.all([
    getSalesLeads().then(
      (rows) => ({ rows, error: null as string | null }),
      (e: unknown) => ({ rows: [], error: e instanceof Error ? e.message : String(e) }),
    ),
    getCertDemand(),
    client.rpc("admin_stats_consultation_speed", { ...rpcRange(period.since, period.until), p_wait_hours: waitHours }),
    client.rpc("admin_stats_consultation_speed", { ...rpcRange(period.prevSince, period.prevUntil), p_wait_hours: waitHours }),
    client.rpc("admin_stats_channel_funnel", rpcRange(period.since, period.until)),
    client.rpc("admin_stats_fill_rates", rpcRange(period.since, period.until)),
    client.rpc("admin_stats_lead_grades", rpcRange(period.since, period.until)),
  ]);

  const summary: SummaryCandidate[] = [];

  // 자격증별 영업 기회
  let opportunities: MetricResult<RankTableMetric>;
  if (leads.error) {
    opportunities = fail(leads.error);
  } else {
    // 공고 표를 못 읽었으면 "준비 중"(아직 안 셈)이 아니라 "확인 불가"로 보인다.
    // 연락 가능한 회원만 센다(이사님 요청 3번): 마케팅 동의 또는 직접 상담 신청.
    // 영업 리드 화면의 "연락 가능 N명" · 엑셀 "영업 리드" 시트와 같은 기준.
    const contactable = leads.rows.filter((r) => r.marketingConsent || r.openConsultation);
    const table = buildOpportunities(contactable, demand.ok ? demand.data.rows : null, demand.ok ? undefined : "확인 불가");
    opportunities = ok(table);
    const top = table.rows[0];
    if (top && Number(top.targets) > 0) {
      const jobs = String(top.openJobs).endsWith("건") ? ` 열린 공고가 ${top.openJobs} 있어요.` : "";
      summary.push({
        text: `${top.name} 영업 대상이 ${top.targets}명으로 가장 많아요.${jobs}`,
        severity: "opportunity",
        magnitude: Number(top.targets),
        icon: "target",
      });
    }
  }
  const demandNote = !demand.ok
    ? `열린 공고 수를 불러오지 못했어요 — ${demand.error}`
    : demand.data.stale
      ? "열린 공고 수는 매일 새벽 6시에 다시 셉니다."
      : null;

  // 상담 처리 속도
  let speed: MetricResult<KpiMetric[]>;
  if (speedCur.error) {
    speed = fail(speedCur.error.message);
  } else {
    const cur = ((speedCur.data ?? []) as SpeedRow[])[0];
    const prev = speedPrev.error ? undefined : ((speedPrev.data ?? []) as SpeedRow[])[0];
    const median = cur?.median_hours === null || cur?.median_hours === undefined ? null : Number(cur.median_hours);
    const prevMedian = prev?.median_hours === null || prev?.median_hours === undefined ? null : Number(prev.median_hours);
    const waiting = Number(cur?.waiting_over ?? 0);
    const handled = Number(cur?.handled ?? 0);
    const items: KpiMetric[] = [
      {
        key: "first_contact",
        label: "신청부터 연락까지",
        unit: "",
        current: median ?? 0,
        previous: prevMedian,
        goodWhen: "down",
        format: "hours",
        missing: median === null,
        note: median === null ? "이번 기간 연락한 신청이 없어요" : `가운데 값 · 연락한 ${handled}건 기준`,
      },
      {
        key: "waiting_over",
        label: `${waitHours}시간 넘게 대기`,
        unit: "건",
        current: waiting,
        previous: null,
        goodWhen: "down",
        note: "지금 '새 신청' 상태로 남은 것",
      },
    ];
    speed = ok(items);
    if (waiting > 0) {
      summary.push({
        text: `상담 신청 ${waiting}건이 ${waitHours}시간 넘게 연락을 기다리고 있어요.`,
        severity: "bad",
        // 지금 바로 전화할 일이라 다른 경고(최대 100)보다 항상 앞에 둔다.
        magnitude: 1000 + waiting,
        icon: "clock",
      });
    }
    if (median !== null) {
      const sentence = kpiSentence(items[0], `직전 ${days}일`);
      if (sentence) summary.push({ ...sentence, sampleSize: handled, icon: "clock" });
    }
  }

  // 상담 가능성 등급 (현재 분포 + 기간 안 이동)
  let grades: MetricResult<DistributionMetric>;
  if (gradeRes.error) {
    grades = fail(gradeRes.error.message);
  } else {
    const rows = (gradeRes.data ?? []) as { grade: string; current_count: number; moved_up: number; moved_down: number }[];
    const byGrade = new Map(rows.map((r) => [r.grade, r]));
    const up = rows.reduce((s, r) => s + Number(r.moved_up), 0);
    const down = rows.reduce((s, r) => s + Number(r.moved_down), 0);
    grades = ok({
      segments: GRADES.map((g) => ({ label: GRADE_LABELS[g], count: Number(byGrade.get(g)?.current_count ?? 0) })),
      footnote:
        up + down === 0
          ? "이번 기간에 등급이 바뀐 사람은 없어요. 등급이 바뀔 때마다 기록이 쌓여요."
          : // 한 사람이 두 번 오르면 2번으로 센다(사람 수가 아니라 바뀐 횟수).
            `이번 기간 등급이 오른 경우 ${up}번 · 내린 경우 ${down}번`,
    });
    if (up > 0) {
      summary.push({
        text: `이번 기간 상담 가능성 등급이 오른 경우가 ${up}번 있어요. 오른 회원부터 연락해 보세요.`,
        severity: "opportunity",
        magnitude: up * 10,
        icon: "up",
      });
    }
  }

  // 어디서 왔나
  let channels: MetricResult<RankTableMetric>;
  if (channelRes.error) {
    channels = fail(channelRes.error.message);
  } else {
    const rows = ((channelRes.data ?? []) as ChannelRow[]).map((r) => {
      const visitors = Number(r.visitors);
      return {
        channel: channelLabel(r.channel),
        visitors: `${visitors}명`,
        signups: withShare(Number(r.signups), visitors),
        completed: withShare(Number(r.completed), visitors),
        consultations: withShare(Number(r.consultations), visitors),
      };
    });
    channels = ok({ columns: CHANNEL_COLUMNS, rows });
  }

  // 영업 정보 채움률
  let fill: MetricResult<FillRateMetric>;
  if (fillRes.error) {
    fill = fail(fillRes.error.message);
  } else {
    const rows = (fillRes.data ?? []) as FillRow[];
    const items = rows.map((r) => ({
      label: FILL_RATE_LABELS[r.item]?.label ?? r.item,
      hint: FILL_RATE_LABELS[r.item]?.hint,
      filled: Number(r.filled),
      total: Number(r.total),
    }));
    fill = ok({ items });
    for (const item of items) {
      const pct = percentOf(item.filled, item.total);
      if (item.total > 0 && pct < STATS_THRESHOLDS.fillWarn) {
        summary.push({
          text: `${item.label} 정보가 있는 사람은 ${pct}%뿐이에요.${item.hint ? ` 할 일: ${item.hint}.` : ""}`,
          severity: "bad",
          magnitude: 100 - pct,
          sampleSize: item.total,
          icon: "search",
        });
      }
    }
  }

  return { summary, opportunities, demandNote, speed, grades, channels, fill };
}
