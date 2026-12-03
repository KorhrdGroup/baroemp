import type { ComparisonMetric } from "@/lib/stats/metrics";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { BAR_BASE, BAR_MUTED } from "./tone";

function ratioText(a: number, b: number): string {
  if (b <= 0) return a > 0 ? "안 한 사람 0" : "-";
  const r = Math.round((a / b) * 10) / 10;
  return `${r}배`;
}

/** 두 무리를 항목별로 나란히. 차이가 큰 항목이 위로 오게 서비스가 정렬해 넘긴다. */
export function ComparisonBars({ data }: { data: ComparisonMetric }) {
  if (data.items.length === 0 || data.sampleSize === 0) return <EmptyLine text="비교할 사람이 아직 없어요." />;
  const max = Math.max(1, ...data.items.flatMap((i) => [i.a, i.b]));
  return (
    <div className="flex flex-col gap-3">
      {data.items.map((item) => (
        <div key={item.label}>
          <div className="mb-1 flex justify-between text-label-1">
            <span className="text-slate-700">{item.label}</span>
            <span className="font-bold text-slate-900">{ratioText(item.a, item.b)}</span>
          </div>
          <BarLine value={item.a} max={max} color={BAR_BASE} />
          <BarLine value={item.b} max={max} color={BAR_MUTED} muted />
        </div>
      ))}
      <div className="flex gap-4 text-label-2 text-slate-500">
        <Legend color={BAR_BASE} label={data.aLabel} />
        <Legend color={BAR_MUTED} label={data.bLabel} />
      </div>
    </div>
  );
}

function BarLine({ value, max, color, muted }: { value: number; max: number; color: string; muted?: boolean }) {
  return (
    <div className="mt-0.5 flex items-center gap-2">
      <span className="block h-2 rounded-sm" style={{ width: `${(value / max) * 85}%`, minWidth: 2, background: color }} />
      <span className={muted ? "text-label-2 text-slate-400" : "text-label-2 text-slate-600"}>{Math.round(value * 10) / 10}</span>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="size-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
