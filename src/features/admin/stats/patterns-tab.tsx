import Link from "next/link";
import { getUsagePatterns } from "@/services/stats/usage-patterns.service";
import { APP_PRELAUNCH_NOTE, USAGE_SOURCE_LABELS, type UsageSource } from "@/lib/stats/labels";
import { cn } from "@/lib/utils";
import { pickSummary } from "@/lib/stats/sentences";
import { STATS_THRESHOLDS } from "@/lib/stats/thresholds";
import { PATTERNS_CARDS, USAGE_SOURCES, statsHref } from "./tabs";
import { DetailsFold, MetricBlock, SmallSampleNote, StatSection } from "./ui/section";
import { SummaryBox } from "./ui/summary-box";
import { KpiGrid } from "./ui/kpi-grid";
import { HeatmapGrid } from "./ui/heatmap-grid";
import { RankTable } from "./ui/rank-table";
import { ComparisonBars } from "./ui/comparison-bars";

/**
 * 이용 패턴: [전체 · 웹 · 앱] → 요약 3줄 → 언제 들어오나 → 한 번 오면 → 많이 가는 길
 * → 신청한 사람은 무엇을 했나 → 어디서 떠나나 → (접힘) 나이대별 서비스. 카드 순서는 tabs.ts 의 PATTERNS_CARDS.
 */
export async function PatternsTab({ days, source }: { days: number; source: UsageSource }) {
  const data = await getUsagePatterns(days, source);
  // 앱 출시 전에는 앱 기록이 시험 사용이라, 앱만 볼 때 요약 제목에도 그 말을 붙인다.
  const sourceTag =
    source === "all"
      ? ""
      : ` · ${USAGE_SOURCE_LABELS[source]}${source === "app" && APP_PRELAUNCH_NOTE ? ` (${APP_PRELAUNCH_NOTE})` : ""}`;

  const cards: Record<(typeof PATTERNS_CARDS)[number], React.ReactNode> = {
    summary: <SummaryBox title={`최근 ${days}일 이용 패턴 요약${sourceTag}`} items={pickSummary(data.summary)} />,
    heatmap: (
      <StatSection title="언제 들어오나" caption="요일 · 시간(한국 시각)별로 들어온 사람 수. 진할수록 많아요">
        <MetricBlock result={data.heatmap}>{(h) => <HeatmapGrid data={h} top={h.top} />}</MetricBlock>
      </StatSection>
    ),
    visits: (
      <StatSection title="한 번 들어오면" caption={`기록 사이가 ${STATS_THRESHOLDS.visitGapMinutes}분 넘게 끊기면 다른 방문으로 셉니다`}>
        <MetricBlock result={data.visits}>{(items) => <KpiGrid items={items} />}</MetricBlock>
      </StatSection>
    ),
    paths: (
      <StatSection title="많이 가는 길" caption="방문마다 처음 본 화면 순서. 같은 화면을 연달아 본 건 한 번으로 셉니다">
        <MetricBlock result={data.paths}>
          {(table) => <RankTable data={table} empty="이 기간 화면 기록이 없어요." />}
        </MetricBlock>
      </StatSection>
    ),
    converters: (
      <StatSection title="상담 신청한 회원은 무엇을 했나" caption="신청 전에 남긴 기록만 회원 1명당 평균으로 셉니다 · 이 기간 안에 신청 전 기록이 없는 회원은 빼서 다른 화면의 신청 수보다 적을 수 있어요">
        <MetricBlock result={data.converters}>
          {(cmp) => (
            <>
              <ComparisonBars data={cmp} />
              {cmp.sampleSize > 0 && <SmallSampleNote n={cmp.sampleSize} />}
            </>
          )}
        </MetricBlock>
      </StatSection>
    ),
    exits: (
      <StatSection
        title="어디서 떠나나"
        caption={`${STATS_THRESHOLDS.inactiveDays}일 넘게 안 들어온 회원이 마지막으로 본 화면`}
        meta="기간과 상관없이 지금 기준"
      >
        <MetricBlock result={data.exits}>
          {(table) => (
            <>
              <RankTable data={table} empty="아직 떠난 회원의 화면 기록이 없어요." />
              {table.total > 0 && <SmallSampleNote n={table.total} />}
            </>
          )}
        </MetricBlock>
      </StatSection>
    ),
    details: (
      <DetailsFold label="자세히 보기 · 나이대별로 쓰는 서비스">
        <StatSection title="나이대별로 쓰는 서비스" caption={`최근 ${days}일 활동한 회원 중 각 서비스를 쓴 사람`}>
          <MetricBlock result={data.ageService}>
            {(table) => <RankTable data={table} empty="이 기간 활동한 회원이 없어요." />}
          </MetricBlock>
        </StatSection>
      </DetailsFold>
    ),
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {USAGE_SOURCES.map((s) => (
            <Link
              key={s.key}
              href={statsHref("patterns", days, undefined, s.key)}
              className={cn(
                "rounded-md px-3.5 py-1.5 text-label-1 font-medium transition-colors",
                s.key === source ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
              )}
            >
              {s.label}
            </Link>
          ))}
        </div>
        <p className="text-label-2 text-slate-400">
          {source === "all"
            ? // 안내 문구 안에도 "·"가 있어 이어 붙이면 항목이 셋으로 끊겨 보이므로 괄호로 묶는다.
              `둘 다 쓴 사람은 웹과 앱 양쪽에 다 셉니다${APP_PRELAUNCH_NOTE ? ` (앱 기록: ${APP_PRELAUNCH_NOTE})` : ""}`
            : `${USAGE_SOURCE_LABELS[source]}에서 남은 기록만 셉니다${source === "app" && APP_PRELAUNCH_NOTE ? ` (${APP_PRELAUNCH_NOTE})` : ""}`}
        </p>
      </div>
      {PATTERNS_CARDS.map((key) => (
        <div key={key}>{cards[key]}</div>
      ))}
    </div>
  );
}
