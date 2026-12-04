import type { FillRateMetric } from "@/lib/stats/metrics";
import { fillTone, percentOf, type RateTone } from "@/lib/stats/judge";

const RING: Record<RateTone, string> = { good: "#12B76A", warn: "#F59E0B", bad: "#F04452", neutral: "#C9CFD8" };

/** 영업 정보 채움률. 항목마다 도넛 하나, 낮은 항목은 "무엇을 하면 올라가는지"를 같이 보인다. */
export function FillRateList({ data }: { data: FillRateMetric }) {
  return (
    <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))]">
      {data.items.map((item) => {
        const p = percentOf(item.filled, item.total);
        const tone = fillTone(p);
        const color = RING[tone];
        const r = Math.max(p, 1);
        return (
          <div key={item.label} className="flex items-center gap-3.5">
            <div
              className="grid size-[72px] shrink-0 place-items-center rounded-full"
              style={{ background: `conic-gradient(${color} 0 ${r}%, #F2F4F6 ${r}% 100%)` }}
            >
              <div className="grid size-14 place-items-center rounded-full bg-white text-[15px] font-bold" style={{ color }}>
                {p}%
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold text-[#191F28]">{item.label}</span>
              <span className="text-xs text-[#8B95A1]">
                {item.filled} / {item.total}명
              </span>
              {item.hint && tone !== "good" && <span className="text-[11px] break-keep text-[#6B7684]">{item.hint}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
