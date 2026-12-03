import Link from "next/link";
import type { RankTableMetric } from "@/lib/stats/metrics";
import { EmptyLine } from "@/features/admin/stats-primitives";
import { C, Dots, fmt } from "./kit";

/**
 * 순위 표(RankTableMetric)를 표 대신 그림으로 보이는 부품들.
 * 서비스는 칸을 "17명" · "8명 (47%)" 같은 글자로 넘기므로 앞 숫자만 읽어 막대 길이에 쓴다.
 */
export function leadingNumber(v: string | number | undefined): number {
  if (typeof v === "number") return v;
  const m = String(v ?? "").match(/^-?[\d,]+(\.\d+)?/);
  return m ? Number(m[0].replace(/,/g, "")) : 0;
}

/** 많이 가는 길: 화면 칩 → 화면 칩 + 막대 + 횟수 */
export function PathList({ data, empty }: { data: RankTableMetric; empty: string }) {
  if (data.rows.length === 0) return <EmptyLine text={empty} />;
  const max = Math.max(1, ...data.rows.map((r) => leadingNumber(r.visits)));
  return (
    <div className="flex flex-col gap-3.5">
      {data.rows.map((r, i) => {
        const steps = String(r.chain).split(" → ");
        const n = leadingNumber(r.visits);
        return (
          <div key={`${r.chain}-${i}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_48px] items-center gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {steps.map((s, k) => (
                <span key={k} className="flex items-center gap-1.5">
                  {k > 0 && <span className="text-[11px] text-[#B0B8C1]">→</span>}
                  <span className="rounded-md bg-[#EEF4FF] px-2.5 py-1 text-[13px] font-medium text-[#1D4ED8]">{s}</span>
                </span>
              ))}
            </div>
            <div className="h-2.5 rounded-[5px] bg-[#F2F4F6]">
              <div className="h-full rounded-[5px]" style={{ width: `${(n / max) * 100}%`, background: C.blue }} />
            </div>
            <span className="text-right text-sm font-bold tabular-nums">{fmt(n)}번</span>
          </div>
        );
      })}
    </div>
  );
}

/** 자격증별 영업 기회: 자격증마다 카드. 관심 회원 점 중 영업 대상은 파랑. */
export function CertCards({ data, empty }: { data: RankTableMetric; empty: string }) {
  if (data.rows.length === 0) return <EmptyLine text={empty} />;
  const maxJobs = Math.max(1, ...data.rows.map((r) => leadingNumber(r.openJobs)));
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
      {data.rows.map((r) => {
        const interested = leadingNumber(r.interested);
        const targets = leadingNumber(r.targets);
        const jobs = leadingNumber(r.openJobs);
        const href = data.link ? String(r[data.link.hrefKey] ?? "") : "";
        return (
          <div
            key={String(r.name)}
            className="flex flex-col gap-3.5 rounded-xl border border-[#ECEEF1] p-[18px]"
            style={{ opacity: targets === 0 ? 0.55 : 1 }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-bold text-[#191F28]">{r.name}</span>
              {href && targets > 0 && (
                <Link href={href} className="shrink-0 text-xs font-semibold text-[#2563EB] hover:underline">
                  명단 →
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Dots n={interested} filled={targets} max={12} size={22} />
              <span className="ml-1 text-xs text-[#6B7684]">
                관심 {fmt(interested)} · <b className="text-[#2563EB]">영업 대상 {fmt(targets)}</b>
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs text-[#6B7684]">
                <span>열린 공고</span>
                <b className="text-[#191F28]">{r.openJobs}</b>
              </div>
              <div className="h-1.5 rounded-[3px] bg-[#F2F4F6]">
                {/* 공고 수는 수십~수천으로 벌어져 로그 눈금으로 그린다 */}
                <div
                  className="h-full rounded-[3px] bg-[#60A5FA]"
                  style={{ width: `${Math.max((Math.log10(jobs + 1) / Math.log10(maxJobs + 1)) * 100, 1)}%` }}
                />
              </div>
            </div>
            <div className="flex justify-between text-xs text-[#6B7684]">
              <span>평균 월급</span>
              <b className="text-[#191F28]">{r.salary}</b>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 어디서 왔나: 경로가 하나면 방문 → 가입 → 진단 끝 → 상담 세로 막대. 여럿이면 표가 낫다(부르는 쪽에서 고른다). */
export function ChannelBars({ row }: { row: Record<string, string | number> }) {
  const steps = [
    ["방문", row.visitors],
    ["가입", row.signups],
    ["진단 끝", row.completed],
    ["상담", row.consultations],
  ] as const;
  const first = Math.max(1, leadingNumber(row.visitors));
  const colors = [C.blueD, C.blueM, C.blueL, C.blueXL];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-[180px] items-end gap-2">
        {steps.map(([label, v], i) => {
          const n = leadingNumber(v);
          const share = Math.round((n / first) * 100);
          return (
            <div key={label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-sm font-bold tabular-nums" style={{ color: n ? C.ink : C.red }}>
                {fmt(n)}명
              </span>
              <span className="text-[11px] text-[#8B95A1]">{share}%</span>
              <div className="flex min-h-0 w-full flex-1 items-end">
                <div
                  className="w-full rounded-t-lg rounded-b-[2px]"
                  style={{ height: `${share}%`, minHeight: 3, background: n ? colors[i] : C.redBg }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        {steps.map(([label]) => (
          <span key={label} className="flex-1 text-center text-xs text-[#4E5968]">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
