import type { DistributionMetric } from "@/lib/stats/metrics";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { C, StackBar, fmt, pct } from "./kit";

/** 앞쪽(높은 등급)일수록 진한 파랑 */
const GRADE_BG = [C.blueD, C.blueM, C.blueL, C.blueXL, "#DDE7FB"];
const GRADE_FG = ["#fff", "#fff", "#1E3A8A", "#1E3A8A", "#1E3A8A"];

/** "A 높음" → ["A", "높음"] */
function splitLabel(label: string): [string, string] {
  const [head, ...rest] = label.split(" ");
  return rest.length > 0 && head.length <= 2 ? [head, rest.join(" ")] : [label, ""];
}

/** 한 막대에 나눠 담는 분포 + 아래에 등급별 사람 수. */
export function DistributionBar({ data }: { data: DistributionMetric }) {
  const total = data.segments.reduce((s, x) => s + x.count, 0);
  if (total === 0) return <EmptyLine text="아직 기록이 없어요." />;
  const at = (i: number) => Math.min(i, GRADE_BG.length - 1);
  return (
    <div className="flex flex-col gap-[18px]">
      <StackBar
        height={48}
        parts={data.segments.map((s, i) => ({ n: s.count, bg: GRADE_BG[at(i)], fg: GRADE_FG[at(i)], label: splitLabel(s.label)[0] }))}
      />
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${data.segments.length}, minmax(0,1fr))` }}>
        {data.segments.map((s, i) => (
          <div key={s.label} className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1.5 text-xs text-[#6B7684]">
              <span className="size-2 rounded-[2px]" style={{ background: GRADE_BG[at(i)] }} />
              {s.label}
            </span>
            <span className="text-xl font-bold tabular-nums text-[#191F28]">
              {fmt(s.count)}
              <span className="text-xs font-medium text-[#8B95A1]"> 명 · {pct(s.count, total)}%</span>
            </span>
          </div>
        ))}
      </div>
      {data.footnote && <span className="text-xs text-[#8B95A1]">{data.footnote}</span>}
    </div>
  );
}
