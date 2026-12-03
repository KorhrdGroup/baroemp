import type { HeatmapMetric } from "@/lib/stats/metrics";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { C, fmt } from "./kit";

const TOP_OUTLINE = "#FF7A45";

function cellColor(v: number, max: number): string {
  if (v <= 0) return "#F1F3F7";
  return `rgba(37,99,235,${(0.18 + (0.82 * v) / max).toFixed(2)})`;
}

/**
 * 요일 × 시간. 진할수록 사람이 많고, 상위 칸은 주황 테두리.
 * 오른쪽은 요일 합계, 아래는 시간 합계 막대.
 */
export function HeatmapGrid({ data, top = [] }: { data: HeatmapMetric; top?: { y: number; x: number }[] }) {
  const max = Math.max(0, ...data.cells.flat());
  if (max === 0) return <EmptyLine text="이 기간에 이용 기록이 없어요." />;
  const isTop = (y: number, x: number) => top.some((t) => t.y === y && t.x === x);
  const rowTotals = data.cells.map((r) => r.reduce((a, b) => a + b, 0));
  const maxRow = Math.max(1, ...rowTotals);
  const colTotals = data.xLabels.map((_, x) => data.cells.reduce((a, r) => a + (r[x] ?? 0), 0));
  const maxCol = Math.max(1, ...colTotals);
  const row: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: `28px repeat(${data.xLabels.length}, minmax(0,1fr)) 64px`,
    gap: 3,
    alignItems: "center",
  };
  // 칸 안 숫자는 큰 칸에만 (작은 칸까지 쓰면 표가 숫자로 덮인다)
  const showAt = Math.max(2, Math.ceil(max * 0.45));
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <div className="flex min-w-[760px] flex-col gap-[3px]">
          <div style={row} className="text-[10px] text-[#8B95A1]">
            <span />
            {data.xLabels.map((x) => (
              <span key={x} className="text-center">
                {/* 3시간마다 + 새벽 칸(기록이 있을 때만 붙는 칸)은 늘 번호를 단다 */}
                {Number(x) % 3 === 0 || Number(x) < 6 ? x : ""}
              </span>
            ))}
            <span className="text-right" title="칸마다 사람 수를 더한 값 - 여러 시간에 들어온 사람은 여러 번 셉니다">칸 합</span>
          </div>
          {data.yLabels.map((y, yi) => (
            <div key={y} style={row}>
              <span className="text-xs text-[#6B7684]">{y}</span>
              {data.cells[yi].map((v, xi) => (
                <div
                  key={data.xLabels[xi]}
                  title={`${y} ${data.xLabels[xi]}시 · ${fmt(v)}명`}
                  className="grid h-7 place-items-center rounded-[5px] text-[11px] font-bold text-white"
                  style={{
                    background: cellColor(v, max),
                    outline: isTop(yi, xi) ? `2px solid ${TOP_OUTLINE}` : "none",
                    outlineOffset: -2,
                  }}
                >
                  {v >= showAt ? fmt(v) : ""}
                </div>
              ))}
              <div className="flex items-center gap-1 pl-1.5">
                <div className="h-2 rounded" style={{ width: (rowTotals[yi] / maxRow) * 36, background: C.blueL }} />
                <span className="text-[11px] text-[#4E5968] tabular-nums">{fmt(rowTotals[yi])}</span>
              </div>
            </div>
          ))}
          <div style={{ ...row, alignItems: "end", height: 44, marginTop: 6 }}>
            <span />
            {colTotals.map((v, x) => (
              <div
                key={data.xLabels[x]}
                title={`${data.xLabels[x]}시 칸 합 ${fmt(v)} (여러 요일에 들어온 사람은 여러 번 셈)`}
                className="rounded-t-[3px]"
                style={{ height: `${(v / maxCol) * 100}%`, minHeight: 2, background: C.blueL }}
              />
            ))}
            <span />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8B95A1]">
        <span>적음</span>
        <div className="flex gap-0.5">
          {["#F1F3F7", "rgba(37,99,235,.25)", "rgba(37,99,235,.5)", "rgba(37,99,235,.75)", C.blue].map((c) => (
            <span key={c} className="h-2.5 w-[18px] rounded-[2px]" style={{ background: c }} />
          ))}
        </div>
        <span>많음</span>
        <span className="ml-3 flex items-center gap-1">
          <span className="size-3 rounded-[3px]" style={{ outline: `2px solid ${TOP_OUTLINE}`, outlineOffset: -2 }} />
          가장 많은 시간 3곳 · 칸에 마우스를 올리면 사람 수
        </span>
      </div>
    </div>
  );
}
