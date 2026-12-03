import type { FillRateMetric } from "@/lib/stats/metrics";
import { fillTone, percentOf } from "@/lib/stats/judge";
import { cn } from "@/lib/utils";
import { TONE_BAR, TONE_TEXT } from "./tone";

/** 영업 정보 채움률. 낮은 항목은 "무엇을 하면 올라가는지"를 같이 보인다. */
export function FillRateList({ data }: { data: FillRateMetric }) {
  return (
    <div className="flex flex-col gap-3.5">
      {data.items.map((item) => {
        const pct = percentOf(item.filled, item.total);
        const tone = fillTone(pct);
        return (
          <div key={item.label}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-label-1">
              <span className="text-slate-700">
                {item.label}
                {item.hint && tone !== "good" && <span className="ml-1.5 text-label-2 text-slate-400">· {item.hint}</span>}
              </span>
              <span className={cn("shrink-0 font-bold tabular-nums", TONE_TEXT[tone])}>
                {pct}% <span className="font-normal text-slate-400">({item.filled}/{item.total})</span>
              </span>
            </div>
            <span className="block h-2 overflow-hidden rounded-full bg-slate-100">
              <span className="block h-full rounded-full" style={{ width: `${Math.max(pct, 1)}%`, background: TONE_BAR[tone] }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
