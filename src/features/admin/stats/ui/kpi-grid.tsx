import type { KpiMetric } from "@/lib/stats/metrics";
import { compare, formatDelta, formatValue, isNegligible, trendTone } from "@/lib/stats/judge";
import { cn } from "@/lib/utils";
import { StatsCard } from "@/features/admin/stats-primitives";
import { TONE_TEXT } from "./tone";

/** 숫자 카드 줄. 지난 기간 대비 증감을 사람 수와 %로 같이 보인다. */
export function KpiGrid({ items }: { items: KpiMetric[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <KpiCard key={item.key} item={item} />
      ))}
    </div>
  );
}

function KpiCard({ item }: { item: KpiMetric }) {
  const c = item.missing ? null : compare(item.current, item.previous);
  const tone = c && isNegligible(c.diff, item.format) ? "neutral" : trendTone(c, item.goodWhen);
  const delta = formatDelta(c, item.unit, item.format);
  const isCount = !item.format || item.format === "count";
  return (
    <StatsCard className="px-4 py-3.5">
      <p className="text-label-2 text-slate-500">{item.label}</p>
      <p className="mt-1 flex items-baseline gap-1">
        <span className="text-title-3 font-bold tracking-tight text-slate-900">
          {item.missing ? "—" : formatValue(item.current, item.format)}
        </span>
        {isCount && !item.missing && <span className="text-label-2 text-slate-500">{item.unit}</span>}
      </p>
      {delta && <p className={cn("mt-1.5 text-label-2 font-medium", TONE_TEXT[tone])}>{delta}</p>}
      {item.note && <p className="mt-1 text-label-2 text-slate-400">{item.note}</p>}
    </StatsCard>
  );
}
