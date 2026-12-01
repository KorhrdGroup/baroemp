"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { REGION_LABELS } from "@/lib/labels";
import type { JobTreeCell } from "@/services/job-tree.service";

/*
  관리자 > 시각화 > 공고 현황 트리. 왼쪽 뿌리(모집 중 공고) → 가운데 직종 묶음(건수) → 오른쪽 지역 줄(건수 막대).
  위 칩으로 출처(고용24 · 사회복지시설)를 거른다. 지역 줄을 누르면 사이트 일자리 목록을 그 직종 · 지역으로 연다.
*/

const SOURCES: { key: string; label: string; color: string }[] = [
  { key: "work24", label: "고용24", color: "#2f6fe4" },
  { key: "ssis_welfare", label: "사회복지시설", color: "#f0a020" },
  { key: "other_source", label: "직접 등록·기타", color: "#94a3b8" },
];

/** 위 두 출처가 아닌 공고(직접 등록 등)는 "직접 등록·기타" 하나로 묶는다. */
function sourceKey(source: string): string {
  return source === "work24" || source === "ssis_welfare" ? source : "other_source";
}

const CATEGORY_COLORS = ["#6d5bd0", "#2f6fe4", "#14a37f", "#f0a020", "#e2557a", "#0ea5e9", "#84cc16", "#a855f7", "#f97316", "#94a3b8"];
const CATEGORIES = [...JOB_CATEGORY_GROUPS.map((g) => ({ key: g.key, label: g.label })), { key: "other", label: "기타 직종" }];

const ROW_H = 34;
const ROW_GAP = 6;
const GROUP_GAP = 14;
const VISIBLE = 4;
const ROOT_RIGHT = 15;
const GROUP_X = 34;
const ROWS_LEFT = 48;

function regionLabel(code: string): string {
  return REGION_LABELS[code as keyof typeof REGION_LABELS] ?? (code === "unknown" ? "지역 미상" : code);
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
}

export function JobTree({ cells }: { cells: JobTreeCell[] }) {
  const [sources, setSources] = useState<Set<string>>(new Set(SOURCES.map((s) => s.key)));
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const bySource = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cells) m.set(sourceKey(c.source), (m.get(sourceKey(c.source)) ?? 0) + c.n);
    return m;
  }, [cells]);

  const groups = useMemo(() => {
    const filtered = cells.map((c) => ({ ...c, source: sourceKey(c.source) })).filter((c) => sources.has(c.source));
    let top = 0;
    const out = [];
    for (let i = 0; i < CATEGORIES.length; i++) {
      const cat = CATEGORIES[i];
      const regionMap = new Map<string, { total: number; bySource: Record<string, number> }>();
      for (const c of filtered.filter((x) => x.category === cat.key)) {
        const r = regionMap.get(c.region) ?? { total: 0, bySource: {} };
        r.total += c.n;
        r.bySource[c.source] = (r.bySource[c.source] ?? 0) + c.n;
        regionMap.set(c.region, r);
      }
      const regions = [...regionMap.entries()].map(([region, v]) => ({ region, ...v })).sort((a, b) => b.total - a.total);
      const total = regions.reduce((acc, r) => acc + r.total, 0);
      const expanded = Boolean(open[cat.key]);
      const shown = expanded ? regions : regions.slice(0, VISIBLE);
      const hasMore = regions.length > VISIBLE;
      const rowCount = Math.max(1, shown.length + (hasMore ? 1 : 0));
      const rows = shown.map((r, j) => ({ ...r, y: top + j * (ROW_H + ROW_GAP) + ROW_H / 2 }));
      const moreY = hasMore ? top + shown.length * (ROW_H + ROW_GAP) + ROW_H / 2 : undefined;
      const height = rowCount * (ROW_H + ROW_GAP) - ROW_GAP;
      out.push({ ...cat, color: CATEGORY_COLORS[i % CATEGORY_COLORS.length], regions, total, rows, moreY, hasMore, expanded, centerY: top + height / 2, bottom: top + height });
      top += height + GROUP_GAP;
    }
    return out;
  }, [cells, sources, open]);

  const grand = groups.reduce((acc, g) => acc + g.total, 0);
  const totalH = Math.max(groups[groups.length - 1]?.bottom ?? ROW_H, ROW_H);
  const rootY = totalH / 2;
  const maxRegion = Math.max(1, ...groups.flatMap((g) => g.rows.map((r) => r.total)));

  function toggleSource(key: string) {
    setSources((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next.size === 0 ? new Set(SOURCES.map((s) => s.key)) : next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {SOURCES.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => toggleSource(s.key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-label-1 font-medium",
              sources.has(s.key) ? "border-slate-300 bg-white text-slate-800" : "border-slate-200 bg-slate-50 text-slate-400",
            )}
          >
            <span className="size-2 rounded-full" style={{ background: s.color }} />
            {s.label}
            <span className="text-label-2 text-slate-400">{(bySource.get(s.key) ?? 0).toLocaleString("ko-KR")}</span>
          </button>
        ))}
        <span className="ml-auto text-label-2 text-slate-400">사이트 일자리 목록과 같은 기준(게시 중 · 마감 전) · 지역 줄을 누르면 목록이 열려요</span>
      </div>

      <div className="relative w-full overflow-x-auto rounded-xl border border-slate-100 bg-white p-4">
        <div className="relative min-w-[900px]" style={{ height: totalH }}>
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 100 ${totalH}`} preserveAspectRatio="none" aria-hidden>
            {groups.map((g) => (
              <g key={g.key}>
                <path d={curve(ROOT_RIGHT, rootY, GROUP_X, g.centerY)} fill="none" stroke={g.color} strokeWidth={1 + (g.total / Math.max(1, grand)) * 6} vectorEffect="non-scaling-stroke" opacity={0.55} />
                {g.rows.map((r) => (
                  <path key={r.region} d={curve(GROUP_X, g.centerY, ROWS_LEFT, r.y)} fill="none" stroke={g.color} strokeWidth={1.1} vectorEffect="non-scaling-stroke" opacity={0.5} />
                ))}
                {g.moreY !== undefined && (
                  <path d={curve(GROUP_X, g.centerY, ROWS_LEFT, g.moreY)} fill="none" stroke={g.color} strokeWidth={1.1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" opacity={0.5} />
                )}
              </g>
            ))}
          </svg>

          <div className="absolute left-0 -translate-y-1/2" style={{ top: rootY, width: `${ROOT_RIGHT}%` }}>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
              <p className="text-label-2 font-semibold text-slate-500">모집 중 공고</p>
              <p className="text-body-1 font-bold text-slate-900">{grand.toLocaleString("ko-KR")}건</p>
            </div>
          </div>

          {groups.map((g) => (
            <div key={g.key} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ top: g.centerY, left: `${GROUP_X}%` }}>
              <span className="relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-label-2 font-bold text-slate-800 ring-4 ring-white" style={{ boxShadow: `inset 0 0 0 1.5px ${g.color}` }}>
                {g.label}
                <span className="font-semibold text-slate-500">{g.total.toLocaleString("ko-KR")}</span>
              </span>
            </div>
          ))}

          {groups.flatMap((g) => [
            ...g.rows.map((r) => {
              // "기타 직종" · "지역 미상"은 사이트 목록에 같은 거르기가 없어 열면 숫자가 안 맞는다 — 링크를 걸지 않는다.
              const linkable = g.key !== "other" && r.region !== "unknown";
              const Row = linkable ? "a" : "div";
              return (
              <Row
                key={`${g.key}-${r.region}`}
                {...(linkable ? { href: `/jobs?category=${g.key}&region=${r.region}`, target: "_blank", rel: "noreferrer" } : {})}
                className={cn(
                  "absolute right-0 flex -translate-y-1/2 items-center gap-3 rounded-lg border border-slate-100 bg-white px-3 text-label-1",
                  linkable && "hover:border-slate-300 hover:bg-slate-50",
                )}
                style={{ top: r.y, left: `${ROWS_LEFT}%`, height: ROW_H }}
              >
                <span className="w-20 shrink-0 font-semibold text-slate-800">{regionLabel(r.region)}</span>
                <span className="relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                  {SOURCES.reduce<{ left: number; els: React.ReactNode[] }>(
                    (acc, s) => {
                      const w = ((r.bySource[s.key] ?? 0) / maxRegion) * 100;
                      acc.els.push(<span key={s.key} className="absolute top-0 h-full" style={{ left: `${acc.left}%`, width: `${w}%`, background: s.color }} />);
                      acc.left += w;
                      return acc;
                    },
                    { left: 0, els: [] },
                  ).els}
                </span>
                <span className="w-16 shrink-0 text-right font-semibold text-slate-700">{r.total.toLocaleString("ko-KR")}건</span>
                <ExternalLink className={cn("size-3.5 shrink-0", linkable ? "text-slate-300" : "invisible")} aria-hidden />
              </Row>
              );
            }),
            ...(g.moreY !== undefined
              ? [
                  <button
                    key={`${g.key}-more`}
                    type="button"
                    onClick={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}
                    className="absolute right-0 flex -translate-y-1/2 items-center justify-between rounded-lg border border-dashed border-slate-200 bg-white px-3 text-label-1 text-slate-500 hover:bg-slate-50"
                    style={{ top: g.moreY, left: `${ROWS_LEFT}%`, height: ROW_H }}
                  >
                    {g.expanded ? "접기" : `다른 지역 ${g.regions.length - VISIBLE}곳 더 보기`}
                    {g.expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </button>,
                ]
              : []),
            ...(g.rows.length === 0 && g.moreY === undefined
              ? [
                  <div
                    key={`${g.key}-empty`}
                    className="absolute right-0 flex -translate-y-1/2 items-center rounded-lg border border-dashed border-slate-100 px-3 text-label-2 text-slate-400"
                    style={{ top: g.centerY, left: `${ROWS_LEFT}%`, height: ROW_H }}
                  >
                    공고 없음
                  </div>,
                ]
              : []),
          ])}
        </div>
      </div>
    </div>
  );
}
