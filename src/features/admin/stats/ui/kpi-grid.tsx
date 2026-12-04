import type { KpiMetric } from "@/lib/stats/metrics";
import { compare, formatDelta, formatValue, isNegligible, trendTone, type Tone } from "@/lib/stats/judge";
import { cn } from "@/lib/utils";

const CHIP: Record<Tone, string> = {
  good: "bg-[#E7F8EF] text-[#0F9D58]",
  bad: "bg-[#FFECE8] text-[#E5432A]",
  neutral: "bg-[#F2F4F6] text-[#6B7684]",
};

/** "▲ 5명 (167%)" → "▲ 5명 · 167%" */
const chipText = (delta: string) => delta.replace(/ \((.*)\)$/, " · $1");

/**
 * 숫자 카드 줄. 지난 기간 대비 증감을 사람 수와 %로 같이 보인다.
 * card: 탭 맨 위 큰 카드(이번 · 직전 막대 포함) / panel: 카드 안 회색 칸.
 */
export function KpiGrid({
  items,
  variant = "card",
  prevLabel = "직전 기간",
}: {
  items: KpiMetric[];
  variant?: "card" | "panel";
  /** 막대 아래 "직전 30일 3명" 의 앞말 */
  prevLabel?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-3",
        variant === "card"
          ? "[grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]"
          : "[grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]",
      )}
    >
      {items.map((item) =>
        variant === "card" ? <KpiCard key={item.key} item={item} prevLabel={prevLabel} /> : <KpiPanel key={item.key} item={item} />,
      )}
    </div>
  );
}

function judge(item: KpiMetric) {
  const c = item.missing ? null : compare(item.current, item.previous);
  const tone: Tone = c && isNegligible(c.diff, item.format) ? "neutral" : trendTone(c, item.goodWhen);
  return { c, tone, delta: formatDelta(c, item.unit, item.format) };
}

function Value({ item, big }: { item: KpiMetric; big?: boolean }) {
  const isCount = !item.format || item.format === "count";
  return (
    <span className="flex items-baseline gap-1">
      <span className={cn("font-bold tracking-tight text-[#191F28]", big ? "text-[34px]" : "text-[28px]")}>
        {item.missing ? "—" : formatValue(item.current, item.format)}
      </span>
      {isCount && !item.missing && <span className="text-sm text-[#8B95A1]">{item.unit}</span>}
    </span>
  );
}

function KpiCard({ item, prevLabel }: { item: KpiMetric; prevLabel: string }) {
  const { c, tone, delta } = judge(item);
  const showBars = !item.missing && item.previous !== null;
  const max = Math.max(item.current, item.previous ?? 0, 1);
  const prevText =
    item.previous !== null && !item.missing
      ? `${prevLabel} ${formatValue(item.previous, item.format)}${!item.format || item.format === "count" ? item.unit : ""}`
      : null;
  return (
    <div className="flex flex-col gap-3.5 rounded-[14px] border border-[#ECEEF1] bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-[#6B7684]">{item.label}</span>
        {c && delta && (
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", CHIP[tone])}>{chipText(delta)}</span>
        )}
      </div>
      <Value item={item} big />
      {showBars && (
        <div className="flex flex-col gap-1.5">
          {(
            [
              ["이번", item.current, "#2563EB"],
              ["직전", item.previous ?? 0, "#C9CFD8"],
            ] as const
          ).map(([label, v, color]) => (
            <div key={label} className="flex items-center gap-2">
              <span className={cn("w-11 text-[11px]", label === "이번" ? "font-semibold text-[#2563EB]" : "text-[#8B95A1]")}>
                {label}
              </span>
              <div className="h-1.5 flex-1 rounded-[3px] bg-[#F2F4F6]">
                <div className="h-full rounded-[3px]" style={{ width: `${Math.max((v / max) * 100, 1.5)}%`, background: color }} />
              </div>
            </div>
          ))}
        </div>
      )}
      {(item.note || prevText) && <span className="text-xs text-[#8B95A1]">{[prevText, item.note].filter(Boolean).join(" · ")}</span>}
    </div>
  );
}

function KpiPanel({ item }: { item: KpiMetric }) {
  const { c, tone, delta } = judge(item);
  const isShare = item.format === "percent" && !item.missing;
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-[#F7F8FA] p-[18px]">
      <span className="text-xs text-[#6B7684]">{item.label}</span>
      <Value item={item} />
      {isShare && (
        <div className="flex h-2 overflow-hidden rounded">
          <div style={{ width: `${Math.min(100, Math.max(0, item.current))}%`, background: "#2563EB" }} />
          <div className="flex-1 bg-[#D6E0F5]" />
        </div>
      )}
      {c && delta && <span className={cn("w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold", CHIP[tone])}>{chipText(delta)}</span>}
      {item.note && <span className="text-[11px] break-keep text-[#8B95A1]">{item.note}</span>}
    </div>
  );
}
