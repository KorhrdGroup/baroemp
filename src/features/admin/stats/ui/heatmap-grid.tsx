import type { HeatmapMetric } from "@/lib/stats/metrics";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { heatColor } from "./tone";

/** 요일 × 시간. 진할수록 사람이 많고, 상위 칸은 주황 테두리. */
export function HeatmapGrid({ data, top = [] }: { data: HeatmapMetric; top?: { y: number; x: number }[] }) {
  const max = Math.max(0, ...data.cells.flat());
  if (max === 0) return <EmptyLine text="이 기간에 이용 기록이 없어요." />;
  const isTop = (y: number, x: number) => top.some((t) => t.y === y && t.x === x);
  return (
    <div className="overflow-x-auto">
      <div
        className="grid min-w-[36rem] gap-0.5 text-[11px] text-slate-400"
        style={{ gridTemplateColumns: `1.75rem repeat(${data.xLabels.length}, minmax(0, 1fr))` }}
      >
        <span />
        {data.xLabels.map((x) => (
          <span key={x} className="text-center">
            {x}
          </span>
        ))}
        {data.yLabels.map((y, yi) => (
          <Row key={y} label={y}>
            {data.cells[yi].map((v, xi) => (
              <span
                key={data.xLabels[xi]}
                title={`${y} ${data.xLabels[xi]}시 · ${v}명`}
                className="h-6 rounded-[3px]"
                style={{
                  background: heatColor(v / max),
                  outline: isTop(yi, xi) ? "2px solid #ea580c" : undefined,
                  outlineOffset: "-2px",
                }}
              />
            ))}
          </Row>
        ))}
      </div>
      <p className="mt-2 text-label-2 text-slate-400">칸에 마우스를 올리면 사람 수가 보여요 · 주황 테두리 = 가장 많은 시간 3곳</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span className="leading-6">{label}</span>
      {children}
    </>
  );
}
