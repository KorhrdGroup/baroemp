import type { CohortMetric } from "@/lib/stats/metrics";
import { rateTone, type RateTone } from "@/lib/stats/judge";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { Dots, fmt } from "./kit";

const RATE_STYLE: Record<RateTone, React.CSSProperties> = {
  good: { background: "#12B76A", color: "#fff" },
  warn: { background: "#FFF1D6", color: "#9A5B00" },
  bad: { background: "#FFE3DE", color: "#E5432A" },
  neutral: { background: "#F2F4F6", color: "#6B7684" },
};

/** 가입 주별 다시 찾아온 비율. 가입자는 점으로, 아직 기간이 안 지난 칸은 점선 "아직". */
export function CohortTable({ data }: { data: CohortMetric }) {
  if (data.rows.length === 0) return <EmptyLine text="이 기간에 가입한 사람이 없어요." />;
  const cols = `72px minmax(0,1.4fr) repeat(${data.columns.length}, minmax(0,1fr))`;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-1.5 text-xs text-[#8B95A1]" style={{ gridTemplateColumns: cols }}>
        <span>가입한 주</span>
        <span>가입</span>
        {data.columns.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      {data.rows.map((row) => (
        <div key={row.label} className="grid items-center gap-1.5" style={{ gridTemplateColumns: cols }}>
          <span className="text-[13px] font-medium text-[#191F28]">{row.label}</span>
          <span className="flex items-center gap-1">
            <Dots n={row.size} max={8} />
            <span className="ml-1 text-xs text-[#6B7684]">{fmt(row.size)}명</span>
          </span>
          {row.rates.map((rate, i) => (
            <div
              key={data.columns[i]}
              className="grid h-9 place-items-center rounded-lg text-[13px] font-semibold tabular-nums"
              style={rate === null ? { color: "#B0B8C1", border: "1px dashed #D5DAE0" } : RATE_STYLE[rateTone(rate)]}
            >
              {rate === null ? "아직" : `${rate}%`}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
