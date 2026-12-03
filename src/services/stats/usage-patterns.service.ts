import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  fail,
  ok,
  type ComparisonMetric,
  type HeatmapMetric,
  type KpiMetric,
  type MetricResult,
  type RankTableMetric,
} from "@/lib/stats/metrics";
import { isSmallSample, percentOf } from "@/lib/stats/judge";
import type { SummaryCandidate } from "@/lib/stats/sentences";
import {
  APP_PRELAUNCH_NOTE,
  pathChainLabel,
  screenLabel,
  SERVICE_LABELS,
  USAGE_SOURCE_LABELS,
  type UsageSource,
} from "@/lib/stats/labels";
import { STATS_THRESHOLDS } from "@/lib/stats/thresholds";
import { AGE_GROUP_LABELS } from "@/lib/labels";
import { rpcRange, statsPeriod } from "./period";
import { kpiSentence } from "./kpi-sentence";
import { toHeatmap, type HeatCell } from "./heatmap";

/**
 * 통계 > 이용 패턴 탭. 집계는 DB 함수(0098)가 하고,
 * 여기서는 화면용 지표 객체 · 요약 후보 문장으로 바꾸기만 한다.
 */

export interface UsagePatterns {
  summary: SummaryCandidate[];
  heatmap: MetricResult<HeatmapMetric & { top: { y: number; x: number }[] }>;
  visits: MetricResult<KpiMetric[]>;
  paths: MetricResult<RankTableMetric>;
  converters: MetricResult<ComparisonMetric>;
  exits: MetricResult<RankTableMetric & { total: number }>;
  ageService: MetricResult<RankTableMetric>;
}

type VisitRow = {
  visits: number;
  median_minutes: number | null;
  median_screens: number | null;
  app_share: number | null;
  median_gap_days: number | null;
};
type ConverterRow = {
  grp: "converted" | "others";
  members: number;
  active_days: number;
  job_views: number;
  result_views: number;
  support_views: number;
  bookmarks: number;
};

const PATH_LIMIT = 5;
const EXIT_LIMIT = 5;
const WEEKDAY_FULL = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"];

/** 14 → "오후 2시" */
export function hourLabel(h: number): string {
  if (h === 0) return "밤 12시";
  if (h < 12) return `오전 ${h}시`;
  if (h === 12) return "낮 12시";
  if (h < 18) return `오후 ${h - 12}시`;
  return `저녁 ${h - 12}시`;
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v));

const CONVERTER_ITEMS: { key: keyof Omit<ConverterRow, "grp" | "members">; label: string; verb: string }[] = [
  { key: "active_days", label: "들어온 날", verb: "더 자주 들어왔어요" },
  { key: "job_views", label: "공고 상세 본 수", verb: "공고 상세를 더 많이 봤어요" },
  { key: "result_views", label: "진단 결과 본 수", verb: "진단 결과를 더 많이 봤어요" },
  { key: "support_views", label: "지원금 본 수", verb: "지원금을 더 많이 봤어요" },
  { key: "bookmarks", label: "찜한 공고", verb: "공고를 더 많이 찜했어요" },
];

const AGE_ORDER = [...Object.keys(AGE_GROUP_LABELS), "unknown"];
const SERVICE_KEYS = ["assessment", "jobs", "support", "resume"] as const;

/**
 * source: 전체 / 웹 / 앱. 웹과 앱을 둘 다 쓴 사람은 양쪽에 다 센다(DB 0099 stats_source_match).
 */
export async function getUsagePatterns(days: number, source: UsageSource = "all"): Promise<UsagePatterns> {
  const client = createAdminSupabaseClient();
  if (!client) {
    const msg = "Supabase 관리자 키가 설정되지 않았습니다.";
    return {
      summary: [],
      heatmap: fail(msg),
      visits: fail(msg),
      paths: fail(msg),
      converters: fail(msg),
      exits: fail(msg),
      ageService: fail(msg),
    };
  }
  const period = statsPeriod(days);
  const p_source = source === "all" ? null : source;
  const range = { ...rpcRange(period.since, period.until), p_source };
  const prevRange = { ...rpcRange(period.prevSince, period.prevUntil), p_source };
  const gap = STATS_THRESHOLDS.visitGapMinutes;

  const [heatRes, visitCur, visitPrev, pathRes, convRes, exitRes, ageRes] = await Promise.all([
    client.rpc("admin_stats_usage_heatmap", range),
    client.rpc("admin_stats_visit_summary", { ...range, p_gap_minutes: gap }),
    client.rpc("admin_stats_visit_summary", { ...prevRange, p_gap_minutes: gap }),
    client.rpc("admin_stats_top_paths", { ...range, p_gap_minutes: gap, p_limit: PATH_LIMIT }),
    client.rpc("admin_stats_converter_behavior", range),
    client.rpc("admin_stats_exit_screens", { p_inactive_days: STATS_THRESHOLDS.inactiveDays, p_limit: EXIT_LIMIT, p_source }),
    client.rpc("admin_stats_age_service", range),
  ]);

  const summary: SummaryCandidate[] = [];
  const prevLabel = `직전 ${days}일`;

  // 언제 들어오나
  let heatmap: UsagePatterns["heatmap"];
  if (heatRes.error) {
    heatmap = fail(heatRes.error.message);
  } else {
    const rows = ((heatRes.data ?? []) as HeatCell[]).map((r) => ({ dow: Number(r.dow), hour: Number(r.hour), people: Number(r.people) }));
    const h = toHeatmap(rows);
    const hours = h.xLabels.map(Number);
    heatmap = ok({ ...h, top: h.top.map((t) => ({ y: t.dow - 1, x: hours.indexOf(t.hour) })) });
    const first = h.top[0];
    if (first) {
      summary.push({
        text: `${WEEKDAY_FULL[first.dow - 1]} ${hourLabel(first.hour)}에 가장 많이 들어와요(${first.people}명). 알림과 상담 전화는 이 시간이 좋아요.`,
        severity: "opportunity",
        magnitude: first.people,
        sampleSize: first.people,
        icon: "clock",
      });
    }
  }

  // 한 번 들어오면
  let visits: MetricResult<KpiMetric[]>;
  if (visitCur.error) {
    visits = fail(visitCur.error.message);
  } else {
    const cur = ((visitCur.data ?? []) as VisitRow[])[0];
    const prev = visitPrev.error ? undefined : ((visitPrev.data ?? []) as VisitRow[])[0];
    // 직전 기간 방문이 너무 적으면(10번 미만) 비교하지 않는다. "4분 짧아졌어요"가 방문 3번과 견준 숫자일 수 있어서다.
    // (화면 기록은 12-01부터 쌓여 그 전 기간과는 방문을 세는 재료부터 다르다.)
    const prevVisits = Number(prev?.visits ?? 0);
    const comparable = prev !== undefined && !isSmallSample(prevVisits);
    const item = (
      key: keyof Omit<VisitRow, "visits">,
      label: string,
      unit: string,
      goodWhen: KpiMetric["goodWhen"],
      format: KpiMetric["format"],
      note?: string,
    ): KpiMetric => {
      const c = num(cur?.[key]);
      return {
        key,
        label,
        unit,
        current: c ?? 0,
        previous: comparable ? num(prev?.[key]) : null,
        goodWhen,
        format,
        missing: c === null,
        note: c === null ? "아직 셀 기록이 없어요" : comparable ? note : [note, `직전 기간 방문 ${prevVisits}번이라 비교 안 함`].filter(Boolean).join(" · "),
      };
    };
    const visitCount = `방문 ${Number(cur?.visits ?? 0)}번 중`;
    const items = [
      item("median_minutes", "한 번 오면 머무는 시간", "", "up", "minutes", "가운데 값"),
      item("median_screens", "한 번 오면 보는 화면", "개", "up", "count", "가운데 값"),
      // 웹이나 앱만 고르면 0% · 100% 라 뜻이 없어 전체일 때만 보인다.
      ...(source === "all"
        ? [item("app_share", "앱으로 들어온 방문", "", "up", "percent", [visitCount, APP_PRELAUNCH_NOTE].filter(Boolean).join(" · "))]
        : []),
      item("median_gap_days", "다시 오기까지", "", "down", "days", "같은 사람의 방문 간격 가운데 값"),
    ];
    visits = ok(items);
    const sample = Math.min(Number(cur?.visits ?? 0), prevVisits);
    for (const k of items) {
      if (k.missing) continue;
      const s = kpiSentence(k, prevLabel);
      if (s) summary.push({ ...s, sampleSize: sample });
    }
  }

  // 많이 가는 길
  let paths: MetricResult<RankTableMetric>;
  if (pathRes.error) {
    paths = fail(pathRes.error.message);
  } else {
    const rows = ((pathRes.data ?? []) as { path_chain: string; visits: number }[]).map((r) => ({
      chain: pathChainLabel(r.path_chain),
      visits: `${Number(r.visits)}번`,
    }));
    paths = ok({
      columns: [
        { key: "chain", label: "들어와서 처음 본 화면 (최대 3개)" },
        { key: "visits", label: "방문", align: "right" },
      ],
      rows,
    });
  }

  // 상담 신청한 사람은 무엇을 했나
  let converters: MetricResult<ComparisonMetric>;
  if (convRes.error) {
    converters = fail(convRes.error.message);
  } else {
    const rows = (convRes.data ?? []) as ConverterRow[];
    const a = rows.find((r) => r.grp === "converted");
    const b = rows.find((r) => r.grp === "others");
    const aCount = Number(a?.members ?? 0);
    // "안 한 회원 0" 항목은 배수를 말할 수 없어 맨 앞에 두되, 무한대끼리 빼서 NaN 이 나지 않게 큰 수로 둔다.
    const ratio = (x: number, y: number) => (y > 0 ? x / y : x > 0 ? 1e9 : 0);
    const items = CONVERTER_ITEMS.map((d) => ({ ...d, a: Number(a?.[d.key] ?? 0), b: Number(b?.[d.key] ?? 0) })).sort(
      (x, y) => ratio(y.a, y.b) - ratio(x.a, x.b),
    );
    converters = ok({
      aLabel: `상담 신청한 회원 ${aCount}명`,
      bLabel: `안 한 회원 ${Number(b?.members ?? 0)}명`,
      items: items.map(({ label, a: av, b: bv }) => ({ label, a: av, b: bv })),
      sampleSize: aCount,
    });
    // "안 한 회원 0" 항목은 배수를 말할 수 없어 빼고 고른다.
    const best = items.find((i) => i.b > 0);
    if (aCount > 0 && best && best.a > best.b) {
      summary.push({
        text: `상담 신청한 회원은 신청 전에 안 한 회원보다 ${Math.round((best.a / best.b) * 10) / 10}배 ${best.verb}.`,
        severity: "opportunity",
        magnitude: Math.min(100, Math.round((best.a / best.b) * 10)),
        sampleSize: aCount,
        icon: "search",
      });
    }
  }

  // 어디서 떠나나
  let exits: UsagePatterns["exits"];
  if (exitRes.error) {
    exits = fail(exitRes.error.message);
  } else {
    const raw = (exitRes.data ?? []) as { screen: string; people: number; total: number }[];
    const total = Number(raw[0]?.total ?? 0);
    exits = ok({
      columns: [
        { key: "screen", label: "마지막으로 본 화면" },
        { key: "people", label: "사람", align: "right" },
        { key: "share", label: "비율", align: "right", emphasis: true },
      ],
      rows: raw.map((r) => ({
        screen: screenLabel(r.screen),
        people: `${Number(r.people)}명`,
        share: `${percentOf(Number(r.people), total)}%`,
      })),
      total,
    });
    const first = raw[0];
    if (first) {
      summary.push({
        // 웹/앱을 고르면 바탕은 "안 들어온 회원 중 그쪽 화면 기록이 있는 사람"이다.
        text:
          source === "all"
            ? `${STATS_THRESHOLDS.inactiveDays}일 넘게 안 들어온 회원 ${total}명 중 ${Number(first.people)}명이 '${screenLabel(first.screen)}' 화면을 마지막으로 떠났어요.`
            : `${STATS_THRESHOLDS.inactiveDays}일 넘게 안 들어온 회원 중 ${USAGE_SOURCE_LABELS[source]} 기록이 있는 ${total}명에서 ${Number(first.people)}명이 '${screenLabel(first.screen)}' 화면을 마지막으로 봤어요.`,
        severity: "bad",
        magnitude: percentOf(Number(first.people), total),
        sampleSize: total,
        icon: "exit",
      });
    }
  }

  // 나이대별 서비스
  let ageService: MetricResult<RankTableMetric>;
  if (ageRes.error) {
    ageService = fail(ageRes.error.message);
  } else {
    const raw = (ageRes.data ?? []) as { age_group: string; service: string; people: number; members: number }[];
    const byAge = new Map<string, { members: number; people: Record<string, number> }>();
    for (const r of raw) {
      const entry = byAge.get(r.age_group) ?? { members: Number(r.members), people: {} };
      entry.people[r.service] = Number(r.people);
      byAge.set(r.age_group, entry);
    }
    const rows = [...byAge.entries()]
      .sort((x, y) => AGE_ORDER.indexOf(x[0]) - AGE_ORDER.indexOf(y[0]))
      .map(([age, e]) => {
        const row: Record<string, string | number> = {
          age: AGE_GROUP_LABELS[age as keyof typeof AGE_GROUP_LABELS] ?? "모름",
          members: `${e.members}명`,
        };
        for (const s of SERVICE_KEYS) {
          const n = e.people[s] ?? 0;
          row[s] = n > 0 ? `${n}명 · ${percentOf(n, e.members)}%` : "-";
        }
        return row;
      });
    ageService = ok({
      columns: [
        { key: "age", label: "나이대" },
        { key: "members", label: "활동 회원", align: "right" },
        ...SERVICE_KEYS.map((s) => ({ key: s, label: SERVICE_LABELS[s], align: "right" as const })),
      ],
      rows,
    });
  }

  return { summary, heatmap, visits, paths, converters, exits, ageService };
}
