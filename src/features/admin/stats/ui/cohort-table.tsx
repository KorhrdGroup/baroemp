import type { CohortMetric } from "@/lib/stats/metrics";
import { rateTone } from "@/lib/stats/judge";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { cn } from "@/lib/utils";
import { TONE_CHIP } from "./tone";

/** 가입 주별 다시 찾아온 비율. 아직 기간이 안 지난 칸은 "아직". */
export function CohortTable({ data }: { data: CohortMetric }) {
  if (data.rows.length === 0) return <EmptyLine text="이 기간에 가입한 사람이 없어요." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[22rem] text-label-1">
        <thead>
          <tr className="text-left text-label-2 text-slate-400">
            <th className="pb-2 font-medium">가입한 주</th>
            <th className="pb-2 font-medium">가입</th>
            {data.columns.map((c) => (
              <th key={c} className="pb-2 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.label} className="border-t border-slate-100">
              <td className="py-2 text-slate-700">{row.label}</td>
              <td className="py-2 tabular-nums text-slate-700">{row.size}명</td>
              {row.rates.map((rate, i) => (
                <td key={data.columns[i]} className="py-2">
                  {rate === null ? (
                    <span className="text-slate-400">아직</span>
                  ) : (
                    <span className={cn("inline-block min-w-12 rounded-md px-2 py-0.5 text-center tabular-nums", TONE_CHIP[rateTone(rate)])}>
                      {rate}%
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
