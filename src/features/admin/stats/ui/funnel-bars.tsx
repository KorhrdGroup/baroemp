import type { FunnelMetric } from "@/lib/stats/metrics";
import { percentOf } from "@/lib/stats/judge";
import { worstDropIndex } from "@/lib/stats/funnel";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { cn } from "@/lib/utils";
import { BAR_BASE, BAR_EMPHASIS } from "./tone";

/** 단계마다 몇 명 남나. 가장 많이 빠지는 단계를 주황으로 강조한다. */
export function FunnelBars({ data }: { data: FunnelMetric }) {
  const first = data.steps[0]?.count ?? 0;
  if (first === 0) return <EmptyLine text="이 기간에 가입한 사람이 없어요." />;
  const worst = worstDropIndex(data.steps);
  return (
    <div className="flex flex-col gap-2.5">
      {data.steps.map((step, i) => {
        const drop = i > 0 ? data.steps[i - 1].count - step.count : 0;
        const isWorst = i === worst;
        return (
          <div key={step.label} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-label-1">
            <span className={cn("text-slate-600", isWorst && "font-bold text-orange-600")}>{step.label}</span>
            <span className="block h-6 overflow-hidden rounded-md bg-slate-100">
              <span
                className="block h-full rounded-md"
                style={{ width: `${percentOf(step.count, first)}%`, background: isWorst ? BAR_EMPHASIS : BAR_BASE }}
              />
            </span>
            <span className="w-32 text-right tabular-nums">
              <b className="text-slate-900">{step.count}명</b>
              <span className="text-slate-400"> · {percentOf(step.count, first)}%</span>
              {drop > 0 && <span className={cn("ml-1", isWorst ? "text-orange-600" : "text-slate-400")}>· {drop}명 빠짐</span>}
            </span>
          </div>
        );
      })}
      {worst > 0 && (
        <p className="mt-1 text-label-2 text-orange-600">
          {data.steps[worst - 1].label} → {data.steps[worst].label} 단계에서 가장 많이 빠져요
        </p>
      )}
    </div>
  );
}
