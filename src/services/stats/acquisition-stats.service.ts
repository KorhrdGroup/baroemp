import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getActivityEventLogger } from "@/lib/activity/event-logger";
import { fail, ok, type MetricResult, type RankTableMetric } from "@/lib/stats/metrics";
import { percentOf } from "@/lib/stats/judge";
import { channelLabel, ENTRY_LABELS } from "@/lib/stats/labels";
import { installChannel, mergeByChannel, sumByPlatform, visitsByChannel, type VisitRow } from "./channel-rows";
import { rpcRange, statsPeriod } from "./period";

/**
 * 통계 > 유입 경로 탭. 집계는 DB 함수(0132)가 하고, 여기서는 화면용 표로 바꾼다.
 * - platforms: 들어온 곳(웹 · 앱스토어 앱 · 플레이스토어 앱)별 방문 → 가입 → 진단 → 상담
 * - signups: 가입 회원의 경로 × 가입한 곳. 가입한 곳 기록이 없는 회원은 모름
 * - visits: 방문자가 처음 들어온 경로별 흐름
 * - installs: 앱 설치 링크(/app)를 누른 수
 */
export interface AcquisitionStats {
  platforms: MetricResult<RankTableMetric>;
  signups: MetricResult<RankTableMetric & { total: number; known: number; answered: number; noPlace: number }>;
  visits: MetricResult<RankTableMetric>;
  installs: MetricResult<RankTableMetric>;
}

type SignupRow = { channel: string; members: number; web: number; ios: number; android: number; unknown: number; answered: number };

const PLATFORM_COLUMNS: RankTableMetric["columns"] = [
  { key: "platform", label: "들어온 곳" },
  { key: "visitors", label: "방문", align: "right", emphasis: true },
  { key: "glanced", label: "기록 한 건뿐", align: "right" },
  { key: "signups", label: "가입", align: "right" },
  { key: "completed", label: "진단 끝", align: "right" },
  { key: "consultations", label: "상담", align: "right" },
];

const SIGNUP_COLUMNS: RankTableMetric["columns"] = [
  { key: "channel", label: "알게 된 경로" },
  { key: "members", label: "가입", align: "right", emphasis: true },
  { key: "web", label: "웹", align: "right" },
  { key: "ios", label: "앱스토어 앱", align: "right" },
  { key: "android", label: "플레이스토어 앱", align: "right" },
  { key: "unknown", label: "가입한 곳 모름", align: "right" },
];

const VISIT_COLUMNS: RankTableMetric["columns"] = [
  { key: "channel", label: "들어온 경로" },
  { key: "visitors", label: "방문", align: "right" },
  { key: "web", label: "웹", align: "right" },
  { key: "ios", label: "앱스토어 앱", align: "right" },
  { key: "android", label: "플레이스토어 앱", align: "right" },
  { key: "signups", label: "가입", align: "right" },
  { key: "completed", label: "진단 끝", align: "right" },
  { key: "consultations", label: "상담", align: "right", emphasis: true },
];

const INSTALL_COLUMNS: RankTableMetric["columns"] = [
  { key: "channel", label: "링크 경로" },
  { key: "campaign", label: "이름" },
  { key: "ios", label: "아이폰 · 맥", align: "right" },
  { key: "android", label: "안드로이드", align: "right" },
  { key: "web", label: "그 밖의 컴퓨터", align: "right" },
];

/** 11, 18 → "11명 · 61%" */
function withShare(n: number, base: number): string {
  return base > 0 ? `${n}명 · ${percentOf(n, base)}%` : `${n}명`;
}

export async function getAcquisitionStats(days: number): Promise<AcquisitionStats> {
  const client = createAdminSupabaseClient();
  if (!client) {
    const msg = "Supabase 관리자 키가 설정되지 않았습니다.";
    return { platforms: fail(msg), signups: fail(msg), visits: fail(msg), installs: fail(msg) };
  }
  const period = statsPeriod(days);
  const range = rpcRange(period.since, period.until);
  const [signupRes, visitRes, installRes] = await Promise.all([
    client.rpc("admin_stats_signup_platforms", range),
    client.rpc("admin_stats_visit_sources", range),
    getActivityEventLogger()
      .findEvents({ eventTypes: ["app_install_link_opened"], since: range.p_since })
      .then(
        (events) => ({ events, error: null as string | null }),
        (e: unknown) => ({ events: [], error: e instanceof Error ? e.message : String(e) }),
      ),
  ]);

  let signups: AcquisitionStats["signups"];
  if (signupRes.error) {
    signups = fail(signupRes.error.message);
  } else {
    const rows = mergeByChannel((signupRes.data ?? []) as SignupRow[], ["members", "web", "ios", "android", "unknown", "answered"], "members");
    const total = rows.reduce((s, r) => s + r.members, 0);
    const unknown = rows.find((r) => r.key === "(unknown)")?.members ?? 0;
    signups = ok({
      columns: SIGNUP_COLUMNS,
      rows: rows.map((r) => ({
        channel: r.label,
        members: withShare(r.members, total),
        web: `${r.web}명`,
        ios: `${r.ios}명`,
        android: `${r.android}명`,
        unknown: `${r.unknown}명`,
      })),
      total,
      known: total - unknown,
      answered: rows.reduce((s, r) => s + r.answered, 0),
      noPlace: rows.reduce((s, r) => s + r.unknown, 0),
    });
  }

  let platforms: AcquisitionStats["platforms"];
  let visits: AcquisitionStats["visits"];
  if (visitRes.error) {
    platforms = fail(visitRes.error.message);
    visits = fail(visitRes.error.message);
  } else {
    const rows = (visitRes.data ?? []) as VisitRow[];
    platforms = ok({
      columns: PLATFORM_COLUMNS,
      rows: sumByPlatform(rows).map((r) => ({
        platform: ENTRY_LABELS[r.platform],
        visitors: `${r.visitors}명`,
        glanced: withShare(r.glanced, r.visitors),
        signups: withShare(r.signups, r.visitors),
        completed: withShare(r.completed, r.visitors),
        consultations: withShare(r.consultations, r.visitors),
      })),
    });
    visits = ok({
      columns: VISIT_COLUMNS,
      rows: visitsByChannel(rows).map((r) => ({
        channel: r.label,
        visitors: `${r.visitors}명`,
        web: `${r.web}명`,
        ios: `${r.ios}명`,
        android: `${r.android}명`,
        signups: withShare(r.signups, r.visitors),
        completed: withShare(r.completed, r.visitors),
        consultations: withShare(r.consultations, r.visitors),
      })),
    });
  }

  let installs: AcquisitionStats["installs"];
  if (installRes.error) {
    installs = fail(installRes.error);
  } else {
    const groups = new Map<string, { channel: string; campaign: string; ios: number; android: number; web: number }>();
    for (const e of installRes.events) {
      const channel = installChannel(e.metadata?.channel, e.anonymousId);
      const campaign = typeof e.metadata?.campaign === "string" ? e.metadata.campaign : "-";
      const store = e.metadata?.store === "ios" || e.metadata?.store === "android" ? e.metadata.store : "web";
      const key = JSON.stringify([channel.toLowerCase(), campaign]);
      const g = groups.get(key) ?? { channel, campaign, ios: 0, android: 0, web: 0 };
      g[store] += 1;
      groups.set(key, g);
    }
    installs = ok({
      columns: INSTALL_COLUMNS,
      rows: [...groups.values()]
        .sort((a, b) => b.ios + b.android + b.web - (a.ios + a.android + a.web))
        .map((g) => ({ ...g, channel: channelLabel(g.channel), ios: `${g.ios}번`, android: `${g.android}번`, web: `${g.web}번` })),
    });
  }

  return { platforms, signups, visits, installs };
}
