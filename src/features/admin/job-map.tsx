"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import { cn } from "@/lib/utils";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { REGION_LABELS } from "@/lib/labels";
import type { JobTreeCell } from "@/services/job-tree.service";
import { C, fmt } from "./stats/ui/kit";

/*
  관리자 > 시각화 > 공고 현황. 2026-12-03 디자인 시안(JobMap) 기준.
  모집 중 공고를 시 · 도 지도에 색 진하기로 칠하고, 지역을 누르면 오른쪽에 그 지역의 직종별 공고 수가 열린다.
  위 칩으로 출처(고용24 · 사회복지시설)를, 지도 위 칩으로 직종을 거른다.
  지도 경계: 통계청 2018 시 · 도 경계(github.com/southkorea/southkorea-maps)를 public/geo 에 두고 쓴다(바깥 서버에 기대지 않게).

  그리기 구조: 바닥 층(17개 시 · 도, 순서 고정) → 들어 올림 층(고른 지역 + 그 안의 지역을 한 번 더) → 이름 층.
  고른 지역을 바닥 층에서 순서만 바꾸면 브라우저가 요소를 옮기며 전환 효과를 끊어서, 덧그림 층에 새로 그려 애니메이션을 준다.
  경계선 문자열은 지도 크기가 바뀔 때만 계산한다(마우스를 움직일 때마다 다시 만들면 버벅인다).
*/

const TOPO_URL = "/geo/skorea-provinces-2018-topo-simple.json";
const MAP_HEIGHT = 560;
const LIFT = 10;

type RegionCode = keyof typeof REGION_LABELS;

/** 통계청 시 · 도 코드 → 우리 지역 코드 */
const KOSTAT: Record<string, RegionCode> = {
  "11": "seoul",
  "21": "busan",
  "22": "daegu",
  "23": "incheon",
  "24": "gwangju",
  "25": "daejeon",
  "26": "ulsan",
  "29": "sejong",
  "31": "gyeonggi",
  "32": "gangwon",
  "33": "chungbuk",
  "34": "chungnam",
  "35": "jeonbuk",
  "36": "jeonnam",
  "37": "gyeongbuk",
  "38": "gyeongnam",
  "39": "jeju",
};
const REGIONS = Object.keys(REGION_LABELS) as RegionCode[];
const isRegion = (code: string): code is RegionCode => Object.hasOwn(REGION_LABELS, code);
/** 안에 들어 있거나 바로 위에 붙은 작은 지역 - 바깥 지역을 들어 올릴 때 같이 올려야 가려지지 않는다. */
const ENCLAVE: Partial<Record<RegionCode, RegionCode[]>> = {
  gyeongbuk: ["daegu"],
  jeonnam: ["gwangju"],
  gyeonggi: ["seoul", "incheon"],
  chungnam: ["daejeon", "sejong"],
  chungbuk: ["daejeon", "sejong"],
};
const LABEL_NUDGE: Partial<Record<RegionCode, [number, number]>> = {
  incheon: [-14, 6],
  sejong: [-2, 2],
  gyeonggi: [0, 16],
  daejeon: [4, 6],
  chungnam: [-10, 0],
};

const SOURCES: { key: string; label: string; color: string }[] = [
  { key: "work24", label: "고용24", color: C.blue },
  { key: "ssis_welfare", label: "사회복지시설", color: "#F0A040" },
  { key: "other_source", label: "직접 등록·기타", color: "#B0B8C1" },
];
/** 위 두 출처가 아닌 공고(직접 등록 등)는 "직접 등록·기타" 하나로 묶는다. */
const sourceKey = (s: string) => (s === "work24" || s === "ssis_welfare" ? s : "other_source");

const CATEGORIES = [...JOB_CATEGORY_GROUPS.map((g) => ({ key: g.key, label: g.label })), { key: "other", label: "기타 직종" }];
const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]));
/** 목록에 없는 직종 key(DB 함수와 어긋난 경우)는 "기타 직종"에 합쳐 숫자가 빠지지 않게 한다. */
const categoryKey = (k: string) => (Object.hasOwn(CATEGORY_LABEL, k) ? k : "other");

type RegionFeature = Feature<Geometry, { code?: string }> & { key: RegionCode };
interface Shape {
  key: RegionCode;
  d: string;
  cx: number;
  cy: number;
}

function lerp(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [A, B] = [p(a), p(b)];
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`;
}
const ramp = (t: number) => lerp("#EEF4FF", "#1240B8", Math.max(0, Math.min(1, t)));

export function JobMap({ cells }: { cells: JobTreeCell[] }) {
  const [features, setFeatures] = useState<RegionFeature[] | null>(null);
  const [error, setError] = useState(false);
  const [sources, setSources] = useState<Set<string>>(() => new Set(SOURCES.map((s) => s.key)));
  const [job, setJob] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionCode | null>(null);
  const [hover, setHover] = useState<{ r: RegionCode; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: MAP_HEIGHT });
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(TOPO_URL)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<Topology>;
      })
      .then((topo) => {
        if (!alive) return;
        const obj = topo.objects[Object.keys(topo.objects)[0]] as GeometryCollection<{ code?: string }>;
        const fc = feature(topo, obj) as FeatureCollection<Geometry, { code?: string }>;
        const list = fc.features
          .map((f) => ({ ...f, key: KOSTAT[f.properties?.code ?? ""] }))
          .filter((f): f is RegionFeature => Boolean(f.key));
        // 파일을 바꿨는데 코드가 하나도 안 맞으면 빈 지도 대신 안내를 띄운다.
        if (list.length === 0) setError(true);
        else setFeatures(list);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(([e]) => {
      clearTimeout(timer);
      const { width, height } = e.contentRect;
      timer = setTimeout(() => setSize({ w: width, h: height }), 100);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  /** 경계선 · 이름 자리: 지도 파일과 크기가 바뀔 때만 계산 */
  const shapes = useMemo<Shape[] | null>(() => {
    if (!features || size.w < 100 || size.h < 100) return null;
    const proj = geoMercator().fitExtent(
      [
        [20, 24],
        [size.w - 20, size.h - 16],
      ],
      { type: "FeatureCollection", features } as FeatureCollection,
    );
    const path = geoPath(proj).digits(1);
    return features.map((f) => {
      const [cx, cy] = path.centroid(f);
      return { key: f.key, d: path(f) ?? "", cx, cy };
    });
  }, [features, size.w, size.h]);

  const bySource = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cells) m.set(sourceKey(c.source), (m.get(sourceKey(c.source)) ?? 0) + c.n);
    return m;
  }, [cells]);

  /** grid[직종][지역] = 공고 수 (고른 출처만) · unknown[직종] = 지역 미상 */
  const { grid, unknown } = useMemo(() => {
    const g: Record<string, Partial<Record<RegionCode, number>>> = {};
    const u: Record<string, number> = {};
    for (const c of cells) {
      if (!sources.has(sourceKey(c.source))) continue;
      const cat = categoryKey(c.category);
      if (isRegion(c.region)) {
        const row = (g[cat] ??= {});
        row[c.region] = (row[c.region] ?? 0) + c.n;
      } else {
        u[cat] = (u[cat] ?? 0) + c.n;
      }
    }
    return { grid: g, unknown: u };
  }, [cells, sources]);

  const total = (r: RegionCode, j: string | null = job) =>
    j ? (grid[j]?.[r] ?? 0) : CATEGORIES.reduce((s, c) => s + (grid[c.key]?.[r] ?? 0), 0);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        REGIONS.map((r) => [r, job ? (grid[job]?.[r] ?? 0) : CATEGORIES.reduce((s, c) => s + (grid[c.key]?.[r] ?? 0), 0)]),
      ) as Record<RegionCode, number>,
    [grid, job],
  );
  const maxReal = Math.max(...REGIONS.map((r) => counts[r]), 0);
  const max = Math.max(maxReal, 1);
  const liftSet = new Set<RegionCode>(region ? [region, ...(ENCLAVE[region] ?? [])] : []);

  // 바닥 층 · 들어 올림 층은 마우스 툴팁이 움직여도 다시 만들지 않는다.
  const baseLayer = useMemo(() => {
    if (!shapes) return null;
    const m = Math.max(...REGIONS.map((r) => counts[r]), 1);
    return shapes.map((s) => ({ key: s.key, d: s.d, fill: ramp(Math.sqrt(counts[s.key]) / Math.sqrt(m)) }));
  }, [shapes, counts]);

  const pickRegion = (r: RegionCode) => setRegion((cur) => (cur === r ? null : r));
  const moveTip = (r: RegionCode) => (e: React.MouseEvent) => {
    const b = wrapRef.current?.getBoundingClientRect();
    if (b) setHover({ r, x: e.clientX - b.left, y: e.clientY - b.top });
  };

  /* 오른쪽 패널 */
  const allSources = sources.size === SOURCES.length;
  const nationwide = REGIONS.reduce((s, r) => s + total(r, null), 0);
  const rows: { key: string; label: string; n: number }[] = region
    ? CATEGORIES.map((c) => ({ key: c.key, label: c.label, n: grid[c.key]?.[region] ?? 0 })).sort((a, b) => b.n - a.n)
    : REGIONS.map((r) => ({ key: r, label: REGION_LABELS[r], n: counts[r] })).sort((a, b) => b.n - a.n);
  const rowsSum = rows.reduce((s, r) => s + r.n, 0);
  const rowsTop = rows[0]?.n || 1;
  const unknownN = job ? (unknown[job] ?? 0) : Object.values(unknown).reduce((s, v) => s + v, 0);

  function toggleSource(key: string) {
    setSources((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next.size === 0 ? new Set(SOURCES.map((s) => s.key)) : next;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <style>{`
        .jm-region{stroke:#fff;stroke-width:1;cursor:pointer;transition:opacity .2s,fill .3s}
        .jm-region:hover{filter:brightness(1.06)}
        .jm-dim .jm-base{opacity:.55}
        .jm-base.gone{fill:#E5E8EB}
        @keyframes jm-up{from{transform:translateY(0)}to{transform:translateY(-${LIFT}px)}}
        .jm-up{transform:translateY(-${LIFT}px);animation:jm-up .28s cubic-bezier(.2,.9,.3,1.3)}
        .jm-region.sel{stroke-width:2;filter:drop-shadow(0 10px 10px rgba(16,40,100,.28)) drop-shadow(0 2px 3px rgba(16,40,100,.2))}
        .jm-lbl{font-size:11px;font-weight:600;pointer-events:none;text-anchor:middle;paint-order:stroke;stroke-width:3px;stroke-linejoin:round}
        .jm-lbl.sel{font-size:14px;font-weight:800}
      `}</style>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {SOURCES.map((s) => {
            const on = sources.has(s.key);
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggleSource(s.key)}
                className={cn(
                  "flex items-center gap-[7px] rounded-[10px] border px-[13px] py-[7px] text-sm",
                  on ? "border-[#2563EB] bg-[#EEF4FF] font-semibold text-[#2563EB]" : "border-[#E5E8EB] bg-white text-[#8B95A1]",
                )}
              >
                <span className="size-2 rounded-full" style={{ background: on ? s.color : "#D1D6DB" }} />
                {s.label}
                <span className="font-normal tabular-nums opacity-65">{fmt(bySource.get(s.key) ?? 0)}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs text-[#8B95A1]">
          사이트 일자리 목록과 같은 기준(게시 중 · 마감 전) · 출처 숫자는 전체 직종 · 지역 미상 포함 · 지역을 누르면 직종별 공고가 열려요
        </span>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        {/* 지도 */}
        <section className="flex min-w-0 flex-[999_1_520px] flex-col gap-3 rounded-2xl border border-[#ECEEF1] bg-white p-5">
          <div className="flex flex-wrap gap-1.5">
            {[null, ...CATEGORIES.map((c) => c.key)].map((k) => {
              const on = k === job;
              return (
                <button
                  key={k ?? "all"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setJob(k)}
                  className={cn(
                    "rounded-full border px-[11px] py-1.5 text-[13px]",
                    on ? "border-[#191F28] bg-[#191F28] font-semibold text-white" : "border-[#E5E8EB] bg-white text-[#4E5968] hover:bg-[#F7F8FA]",
                  )}
                >
                  {k ? CATEGORY_LABEL[k] : "전체 직종"}
                </button>
              );
            })}
          </div>

          {/* 높이를 고정해, 오른쪽 목록 길이가 바뀌어도 지도가 줄었다 커졌다 하지 않게 한다. */}
          <div ref={wrapRef} className={cn("relative", region && "jm-dim")} style={{ height: MAP_HEIGHT }}>
            {shapes && baseLayer && (
              <svg viewBox={`0 0 ${size.w} ${size.h}`} className="block size-full" role="img" aria-label="시 · 도별 모집 중 공고 지도">
                <rect width={size.w} height={size.h} fill="transparent" onClick={() => setRegion(null)} />
                <g>
                  {baseLayer.map((s) => (
                    <path
                      key={s.key}
                      d={s.d}
                      fill={s.fill}
                      className={cn("jm-region jm-base", liftSet.has(s.key) && "gone")}
                      onClick={(e) => {
                        e.stopPropagation();
                        pickRegion(s.key);
                      }}
                      onMouseMove={moveTip(s.key)}
                      onMouseLeave={() => setHover(null)}
                    />
                  ))}
                </g>
                {region && (
                  // 고른 지역 → 그 안의 지역 순서로 덧그려 안쪽 지역이 위에 오게 한다. key 에 region 을 넣어 고를 때마다 애니메이션이 다시 돈다.
                  <g key={region} className="jm-up">
                    {[region, ...(ENCLAVE[region] ?? [])].map((r) => {
                      const s = baseLayer.find((b) => b.key === r);
                      if (!s) return null;
                      return (
                        <path
                          key={r}
                          d={s.d}
                          fill={s.fill}
                          className={cn("jm-region", r === region && "sel")}
                          onClick={(e) => {
                            e.stopPropagation();
                            pickRegion(r);
                          }}
                          onMouseMove={moveTip(r)}
                          onMouseLeave={() => setHover(null)}
                        />
                      );
                    })}
                  </g>
                )}
                <g>
                  {shapes.map((s) => {
                    const [nx, ny] = LABEL_NUDGE[s.key] ?? [0, 0];
                    const dark = counts[s.key] > max * 0.35;
                    const up = liftSet.has(s.key);
                    return (
                      <text
                        key={up ? `${s.key}-${region}` : s.key}
                        x={s.cx + nx}
                        y={s.cy + ny + 4}
                        className={cn("jm-lbl", s.key === region && "sel", up && "jm-up")}
                        fill={dark ? "#fff" : "#191F28"}
                        stroke={dark ? "rgba(18,64,184,.55)" : "rgba(255,255,255,.85)"}
                      >
                        {REGION_LABELS[s.key]}
                      </text>
                    );
                  })}
                </g>
              </svg>
            )}
            {hover && (
              <div
                className="pointer-events-none absolute rounded-lg bg-[#191F28] px-2.5 py-[7px] text-xs whitespace-nowrap text-white"
                style={{ left: hover.x, top: hover.y, transform: "translate(-50%, calc(-100% - 12px))" }}
              >
                <b>{REGION_LABELS[hover.r]}</b> · {job ? `${CATEGORY_LABEL[job]} ` : ""}
                {fmt(counts[hover.r])}건
              </div>
            )}
            {!shapes && !error && <div className="absolute inset-0 grid place-items-center text-sm text-[#8B95A1]">지도를 불러오는 중…</div>}
            {error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-[#8B95A1]">
                지도 데이터를 불러오지 못했어요
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-lg border border-[#E5E8EB] bg-white px-3 py-1.5 text-xs text-[#4E5968]"
                >
                  다시 불러오기
                </button>
              </div>
            )}
            {shapes && maxReal === 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-2 text-center text-sm text-[#8B95A1]">
                고른 조건에 모집 중인 공고가 없어요
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {maxReal > 0 ? (
              <div className="flex items-center gap-2.5 text-xs text-[#8B95A1]">
                <span className="tabular-nums">0</span>
                {/* 색은 제곱근 단계라 막대 가운데가 최대의 1/4 이다. */}
                <div className="relative h-2 w-40 rounded" style={{ background: `linear-gradient(90deg, ${ramp(0)}, ${ramp(0.5)}, ${ramp(1)})` }}>
                  <span className="absolute top-2.5 left-1/2 -translate-x-1/2 text-[10px] tabular-nums">{fmt(Math.round(maxReal / 4))}</span>
                </div>
                <span className="tabular-nums">{fmt(maxReal)}</span>
                <span>건</span>
              </div>
            ) : (
              <span className="text-xs text-[#8B95A1]">공고 없음</span>
            )}
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-[#B0B8C1]">지도: 통계청 2018 시 · 도 경계</span>
              <button
                type="button"
                onClick={() => {
                  setRegion(null);
                  setJob(null);
                }}
                className="rounded-lg border border-[#E5E8EB] bg-white px-3 py-1.5 text-xs text-[#4E5968] hover:bg-[#F7F8FA]"
              >
                전국 보기
              </button>
            </div>
          </div>
        </section>

        {/* 오른쪽 패널 */}
        <aside className="flex max-w-full flex-[1_1_320px] flex-col gap-4 rounded-2xl border border-[#ECEEF1] bg-white p-[22px]">
          {region ? (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#2563EB]">지역</div>
                  <div className="mt-1 text-[26px] font-extrabold">{REGION_LABELS[region]}</div>
                  <div className="mt-1 text-[13px] text-[#8B95A1]">
                    모집 중 {fmt(rowsSum)}건 · 전국의 {((rowsSum / (nationwide || 1)) * 100).toFixed(1)}%{job && " · 전체 직종 기준"}
                  </div>
                </div>
                <button type="button" onClick={() => setRegion(null)} aria-label="지역 닫기" className="text-xl text-[#8B95A1]">
                  ×
                </button>
              </div>
              <div className="text-[13px] font-semibold text-[#4E5968]">직종별 공고 · 누르면 지도에 그 직종만</div>
            </>
          ) : (
            <>
              <div>
                <div className="text-xs font-semibold text-[#8B95A1]">{job ? CATEGORY_LABEL[job] : "전체 직종"}</div>
                <div className="mt-1 text-[26px] font-extrabold tabular-nums">
                  {fmt(rowsSum)}
                  <span className="ml-[3px] text-[15px] font-medium text-[#8B95A1]">건</span>
                </div>
                <div className="mt-1 text-[13px] text-[#8B95A1]">
                  지역별 모집 중 공고{unknownN > 0 && ` · 지역 미상 ${fmt(unknownN)}건 제외`}
                </div>
              </div>
              <div className="text-[13px] font-semibold text-[#4E5968]">지역 순위</div>
            </>
          )}
          <div className="flex flex-col gap-0.5">
            {rows.map((r) => {
              const on = region ? r.key === job : false;
              // "기타 직종"은 사이트 목록에 같은 거르기가 없어 열면 숫자가 안 맞는다 - 링크를 걸지 않는다.
              const link = region && r.key !== "other" && r.n > 0 ? `/jobs?category=${r.key}&region=${region}` : null;
              return (
                <div
                  key={r.key}
                  className={cn("grid items-center gap-2.5 rounded-lg text-sm", on ? "bg-[#F0F4FF]" : "hover:bg-[#F7F8FA]")}
                  style={{ gridTemplateColumns: "minmax(0,1fr) 20px" }}
                >
                  <button
                    type="button"
                    {...(region ? { "aria-pressed": on } : {})}
                    onClick={() => (region ? setJob(job === r.key ? null : r.key) : setRegion(r.key as RegionCode))}
                    className="grid items-center gap-2.5 px-1 py-[7px] text-left"
                    style={{ gridTemplateColumns: "116px minmax(28px,1fr) 64px" }}
                  >
                    <span className="truncate" title={r.label}>
                      {r.label}
                    </span>
                    <span className="block h-1.5 overflow-hidden rounded-[3px] bg-[#F0F2F5]">
                      <span
                        className="block h-full rounded-[3px] transition-[width] duration-300"
                        style={{ width: `${r.n ? Math.max(1.5, (r.n / rowsTop) * 100) : 0}%`, background: C.blue }}
                      />
                    </span>
                    <span className="text-right text-[13px] text-[#4E5968] tabular-nums">{fmt(r.n)}건</span>
                  </button>
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noreferrer"
                      title={allSources ? "사이트 일자리 목록에서 열기" : "사이트 일자리 목록에서 열기 · 목록은 모든 출처 기준이라 숫자가 더 클 수 있어요"}
                      aria-label={`${r.label} 공고 목록 열기`}
                      className="text-[#B0B8C1] hover:text-[#2563EB]"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
