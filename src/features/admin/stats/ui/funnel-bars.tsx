import type { FunnelMetric } from "@/lib/stats/metrics";
import { percentOf } from "@/lib/stats/judge";
import { worstDropIndex } from "@/lib/stats/funnel";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { cn } from "@/lib/utils";
import { C, fmt } from "./kit";

/** 단계마다 몇 명 남나. 단계 사이에 빠진 사람 수를 칩으로, 가장 많이 빠지는 단계는 붉게. */
export function FunnelBars({ data }: { data: FunnelMetric }) {
  const first = data.steps[0]?.count ?? 0;
  if (first === 0) return <EmptyLine text="이 기간에 가입한 사람이 없어요." />;
  const worst = worstDropIndex(data.steps);
  return (
    <div className="flex flex-col">
      {data.steps.map((step, i) => {
        const drop = i > 0 ? data.steps[i - 1].count - step.count : 0;
        const isWorst = i === worst && worst > 0;
        const share = percentOf(step.count, first);
        return (
          <div key={step.label} className="flex flex-col">
            {i > 0 && (
              <div className="flex justify-center py-1">
                <span
                  className={cn(
                    "rounded-[10px] px-2 py-0.5 text-[11px] font-semibold",
                    isWorst
                      ? "bg-[#FFECE8] text-[#E5432A]"
                      : drop !== 0
                        ? "bg-[#F2F4F6] text-[#6B7684]"
                        : "bg-[#E7F8EF] text-[#0F9D58]",
                  )}
                >
                  {/* 다음 단계가 더 많을 수도 있다(예: 진단 없이 바로 상담 신청). 그때는 "늘어남". */}
                  {drop > 0
                    ? `↓ ${fmt(drop)}명 빠짐${isWorst ? " · 가장 큰 비율로 빠짐" : ""}`
                    : drop < 0
                      ? `↑ ${fmt(-drop)}명 늘어남`
                      : "↓ 모두 넘어감"}
                </span>
              </div>
            )}
            <div className="grid grid-cols-[84px_1fr_84px] items-center gap-3">
              <span className={cn("text-[13px]", isWorst ? "font-bold text-[#E5432A]" : "font-medium text-[#191F28]")}>
                {step.label}
              </span>
              <div className="flex h-10 justify-center rounded-lg bg-[#F7F8FA]">
                <div
                  className="rounded-lg"
                  style={{
                    width: `${share}%`,
                    minWidth: 2,
                    background: step.count ? (i ? C.blueM : C.blue) : "transparent",
                    border: step.count ? "none" : "1.5px dashed #FF8A75",
                  }}
                />
              </div>
              <div className="flex flex-col items-end tabular-nums">
                <span className={cn("text-[15px] font-bold", isWorst ? "text-[#E5432A]" : "text-[#191F28]")}>{fmt(step.count)}명</span>
                <span className="text-[11px] text-[#8B95A1]">{share}%</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
