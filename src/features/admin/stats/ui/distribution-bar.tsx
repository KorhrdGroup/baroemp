import type { DistributionMetric } from "@/lib/stats/metrics";
import { EmptyLine, SCALE } from "@/features/admin/stats-primitives";

/** 한 막대에 나눠 담는 분포. 앞쪽(높은 등급)일수록 진한 파랑. */
export function DistributionBar({ data }: { data: DistributionMetric }) {
  const total = data.segments.reduce((s, x) => s + x.count, 0);
  if (total === 0) return <EmptyLine text="아직 기록이 없어요." />;
  return (
    <div>
      <div className="flex h-8 gap-0.5 overflow-hidden rounded-md">
        {data.segments
          .filter((s) => s.count > 0)
          .map((s) => {
            const i = data.segments.indexOf(s);
            return (
              <span
                key={s.label}
                className="flex items-center justify-center text-label-2 font-medium"
                style={{
                  flex: s.count,
                  background: SCALE[Math.min(i, SCALE.length - 1)],
                  color: i < 2 ? "#fff" : "#1e3a8a",
                }}
              >
                {s.label} {s.count}
              </span>
            );
          })}
      </div>
      {data.footnote && <p className="mt-2 text-label-1 text-slate-600">{data.footnote}</p>}
    </div>
  );
}
