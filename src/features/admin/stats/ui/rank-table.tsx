import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { RankTableMetric } from "@/lib/stats/metrics";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { cn } from "@/lib/utils";

/**
 * 순위 표. 자격증 기회 · 많이 가는 길 · 떠나는 화면 · 어디서 왔나가 모두 이 모양이다.
 * 첫 줄을 굵게, emphasis 열은 파랑으로. 값이 0인 행은 흐리게.
 */
export function RankTable({ data, empty, dimKey }: { data: RankTableMetric; empty?: string; dimKey?: string }) {
  if (data.rows.length === 0) return <EmptyLine text={empty} />;
  const cols = data.columns;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] text-[13px]">
        <thead>
          <tr className="text-[11px] text-[#8B95A1]">
            {cols.map((c) => (
              <th key={c.key} className={cn("pb-2 font-medium", c.align === "right" ? "text-right" : "text-left")}>
                {c.label}
              </th>
            ))}
            {data.link && <th className="pb-2" />}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => {
            const dim = dimKey !== undefined && Number(row[dimKey]) === 0;
            const href = data.link ? String(row[data.link.hrefKey] ?? "") : "";
            return (
              <tr key={`${String(row[cols[0].key])}-${i}`} className={cn("border-t border-[#F2F4F6]", dim && "text-[#B0B8C1]")}>
                {cols.map((c, ci) => (
                  <td
                    key={c.key}
                    className={cn(
                      "py-3 tabular-nums",
                      c.align === "right" ? "text-right" : "text-left",
                      !dim && ci === 0 && "font-semibold text-[#191F28]",
                      !dim && ci > 0 && "text-[#4E5968]",
                      !dim && c.emphasis && "font-bold text-[#2563EB]",
                    )}
                  >
                    {row[c.key]}
                  </td>
                ))}
                {data.link && (
                  <td className="py-3 text-right">
                    {href && !dim && (
                      <Link href={href} className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#2563EB] hover:underline">
                        {data.link.label}
                        <ArrowRight className="size-3.5" />
                      </Link>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
