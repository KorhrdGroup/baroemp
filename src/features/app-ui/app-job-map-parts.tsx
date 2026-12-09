"use client";

import { useState } from "react";
import Link from "next/link";
import { Briefcase, Check, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { REGION_LABELS } from "@/lib/labels";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { SIGUNGU_BY_REGION } from "@/lib/regions/sigungu-list";
import type { Region } from "@/types";
import { AppSheet } from "./app-sheet";
import { SaveStar } from "./app-home-parts";
import type { AppMapJob } from "./app-job-map-data";

/*
  앱 일자리 지도의 조각(확정안 map.tsx Marker · Cluster · PinDot look="c", parts.tsx CategoryIcon · FeedItem v="final" · Sheet 를 옮김, 12/9 9차).
  화면 틀은 app-job-map.tsx.
  - MapJobPin: 흰 동그라미에 직종 그림 + 위 급여 말풍선(종류 옅게 · 금액 굵게) + 가까이 보면 아래 회사 이름. 고르면 파랗게
  - MapClusterPin: 흰 동그라미 "○건" 앞에 파란 가방 · 옅은 파란 테두리(12/9)
  - MapFeedItem: 아래 판 공고 줄(글자만, 12/9 직종 그림 칸 뺌) + 오른쪽 위 별(찜)
  - MapTownSheet: "어느 동네에서 찾을까요?" 고르기 판
*/

/* ---------- 직종 그림(확정안 CategoryIcon) ---------- */

// 파랑 쓰는 기준: 그림마다 한 군데만. 나머지는 먹색 + 옅은 회색
const INK = "#4A515E";
const SOFT = "#CED3DA";
const POINT = "#2469FF";

const CATEGORY_ART: Record<string, React.ReactNode> = {
  care_worker: (
    <>
      <path d="M12 14.5s-5.5-3.1-5.5-7a3 3 0 0 1 5.5-1.7 3 3 0 0 1 5.5 1.7c0 3.9-5.5 7-5.5 7z" fill={POINT} />
      <path d="M2.5 17c2.4 0 4 2.5 6.5 2.5h5.5c1.4 0 1.4-2.2 0-2.2H11" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  cook: (
    <>
      <path d="M9 2.5c-1 1.2 1 2.3 0 3.5M13 2.5c-1 1.2 1 2.3 0 3.5" stroke={POINT} strokeWidth="1.8" strokeLinecap="round" />
      <rect x="4" y="8" width="16" height="3" rx="1.5" fill={SOFT} />
      <path d="M5 11h14v6.5a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 17.5z" fill={INK} />
      <path d="M2 13h3M19 13h3" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  facility_cleaning: (
    <>
      <path d="M12 2.5v9" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7 13.5h10l2 8H5z" fill={SOFT} />
      <path d="M9.5 16.5v3M12 16.5v3M14.5 16.5v3" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <rect x="7" y="11" width="10" height="3.2" rx="1.2" fill={POINT} />
    </>
  ),
  security: (
    <>
      <path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z" fill={SOFT} />
      <path d="M8.5 12l2.5 2.5 4.5-5" stroke={POINT} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  logistics_driver: (
    <>
      <rect x="1.5" y="6" width="12" height="11" rx="1.8" fill={INK} />
      <path d="M13.5 9.5h4.3l4.2 4V17h-8.5z" fill={POINT} />
      <circle cx="6.5" cy="18" r="2.6" fill="#222222" />
      <circle cx="17.5" cy="18" r="2.6" fill="#222222" />
    </>
  ),
  nurse_assistant: (
    <>
      <rect x="2.5" y="4" width="19" height="17" rx="4" fill={SOFT} />
      <path d="M12 8v9M7.5 12.5h9" stroke={POINT} strokeWidth="3.4" strokeLinecap="round" />
    </>
  ),
  office_admin: (
    <>
      <rect x="2.5" y="4" width="19" height="13" rx="2.2" fill={INK} />
      <rect x="5" y="6.5" width="14" height="8" rx="1" fill={SOFT} />
      <path d="M12 17v3M8 20.5h8" stroke={POINT} strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  all: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2" fill={INK} />
      <rect x="13" y="3" width="8" height="8" rx="2" fill={SOFT} />
      <rect x="3" y="13" width="8" height="8" rx="2" fill={SOFT} />
      <rect x="13" y="13" width="8" height="8" rx="2" fill={POINT} />
    </>
  ),
  // 위 직종에 들지 않는 공고(사회복지 · 보육 포함): 서류 가방
  etc: (
    <>
      <path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7" stroke={INK} strokeWidth="2" />
      <rect x="3" y="7" width="18" height="13" rx="2.5" fill={SOFT} />
      <path d="M3 9.5A2.5 2.5 0 0 1 5.5 7h13A2.5 2.5 0 0 1 21 9.5V13H3z" fill={INK} />
      <rect x="10" y="11" width="4" height="4" rx="1" fill={POINT} />
    </>
  ),
};

/** 워크넷 6자리 직종 코드 → 묶음 key(가장 길게 맞는 앞자리). 직종 key 를 그대로 받아도 된다 */
function categoryKeyOf(value: string | null): string {
  if (!value) return "etc";
  if (CATEGORY_ART[value]) return value;
  let best: { key: string; len: number } | null = null;
  for (const g of JOB_CATEGORY_GROUPS) {
    for (const p of g.prefixes) {
      if (value.startsWith(p) && (!best || p.length > best.len)) best = { key: g.key, len: p.length };
    }
  }
  return best?.key ?? "etc";
}

export function MapCategoryIcon({ id, className }: { id: string | null; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-7", className)}>
      {CATEGORY_ART[categoryKeyOf(id)] ?? CATEGORY_ART.etc}
    </svg>
  );
}

/** 판 맨 위 직종 칸(확정안 CATEGORIES: 전체 + 일곱). key 는 운영 직종 묶음과 같다 */
export const MAP_CATEGORIES = [
  { id: "all", label: "전체" },
  { id: "care_worker", label: "요양보호" },
  { id: "cook", label: "조리·주방" },
  { id: "facility_cleaning", label: "미화·시설" },
  { id: "security", label: "경비·보안" },
  { id: "logistics_driver", label: "배송·운전" },
  { id: "nurse_assistant", label: "간호조무" },
  { id: "office_admin", label: "사무·행정" },
];

/* ---------- 핀 ---------- */

/** 지도 위 글자 둘레의 흰 테두리(당근 지도의 장소 이름처럼 바탕 없이 읽히게) */
const HALO = "[text-shadow:0_0_2px_#fff,0_0_2px_#fff,0_0_3px_#fff,0_0_4px_#fff]";
const SHADOW = "shadow-[0_1px_4px_rgba(0,0,0,0.28)]";

/** 공고 핀의 동그라미: 흰 바탕에 직종 그림. 고르면 파란 테두리로 조금 커진다 */
function PinDot({ category, on }: { category: string | null; on?: boolean }) {
  return (
    <span className={cn("flex size-9 items-center justify-center rounded-full bg-white transition-transform duration-150", SHADOW, on && "scale-110 ring-[3px] ring-baro-blue")}>
      <MapCategoryIcon id={category} className="size-5.5" />
    </span>
  );
}

/**
 * 공고 핀 하나(확정안 Marker look="c"). 이 상자(동그라미 크기)의 가운데가 공고 자리이고, 말풍선 · 이름은 둘레에 붙어 함께 눌린다.
 * named = 가까이 볼 때 아래에 회사 이름
 */
export function MapJobPin({ job, on, named }: { job: Pick<AppMapJob, "category" | "company" | "pay">; on: boolean; named: boolean }) {
  const pay = job.pay;
  return (
    <span className="relative flex">
      {pay && (
        <span
          className={cn(
            "absolute bottom-full left-1/2 mb-1 flex h-8 -translate-x-1/2 items-center gap-1 rounded-full px-3 text-body-3 whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.18)]",
            on ? "bg-baro-blue text-white" : "bg-white text-slate-900",
          )}
        >
          <span className={cn("font-medium", on ? "text-white/85" : "text-slate-600")}>{pay[0]}</span>
          <span className="font-semibold">{pay[1]}</span>
        </span>
      )}
      <PinDot category={job.category} on={on} />
      {(on || named) && job.company && (
        <span className={cn("absolute top-full left-1/2 mt-0.5 max-w-32 -translate-x-1/2 truncate px-1 text-body-3 font-semibold whitespace-nowrap text-slate-900", HALO)}>
          {job.company}
        </span>
      )}
    </span>
  );
}

/** 12,345 → "1.2만"(웹 지도 묶음과 같은 줄임) */
function shortCount(n: number): string {
  if (n >= 10000) return `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;
  return n.toLocaleString("ko-KR");
}

/** 가까운 핀 묶음 "○건"(확정안 Cluster look="c"): 흰 동그라미, 앞에 작은 파란 가방 · 옅은 파란 테두리(12/9). 고르면 파랗게 */
export function MapClusterPin({ count, on }: { count: number; on: boolean }) {
  return (
    <span
      className={cn(
        "flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-2.5 pl-2 text-body-3 font-semibold whitespace-nowrap ring-2",
        SHADOW,
        on ? "bg-baro-blue text-white ring-baro-blue/20" : "bg-white text-slate-900 ring-baro-blue/35",
      )}
    >
      <Briefcase className={cn("size-4 shrink-0", on ? "text-white" : "text-baro-blue")} strokeWidth={2.4} aria-hidden />
      {shortCount(count)}건
    </span>
  );
}

/* ---------- 아래 판 공고 줄 ---------- */

/**
 * 공고 한 줄(확정안 FeedItem v="final"): 제목 두 줄 / 동네 · 언제 / 급여 / 근무 요일 · 시간. 오른쪽 위 별(찜).
 * 확정안의 "약 ○km"(집에서의 거리)는 집 위치가 없어 뺀다. town = 위에 이미 보이는 동네 — 그 동네 공고면 동네 이름을 뺀다
 */
export function MapFeedItem({ job, town, saved, pop, onSave }: { job: AppMapJob; town?: string; saved: boolean; pop: boolean; onSave: () => void }) {
  const time = [job.days, job.hours].filter(Boolean).join(" · ");
  const district = job.district && job.district !== town ? (job.district.split(" ").at(-1) ?? "") : "";
  const meta = [district, job.age].filter(Boolean).join(" · ");
  return (
    <div className="relative">
      <Link href={`/jobs/${job.id}`} className="flex gap-4 py-5">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 pr-9 text-body-1 leading-[1.4] font-medium break-keep text-slate-900">{job.title}</span>
          {meta && <span className="mt-1 block truncate text-body-3 text-slate-500">{meta}</span>}
          <span className="mt-1.5 block truncate text-body-1 font-semibold text-slate-900">
            {job.typeLabel && `${job.typeLabel} `}
            {job.amount}
          </span>
          {time && <span className="mt-0.5 block truncate text-body-3 text-slate-600">{time}</span>}
        </span>
      </Link>
      <SaveStar on={saved} pop={pop} onClick={onSave} />
    </div>
  );
}

/* ---------- 동네 고르기 판 ---------- */

const REGIONS = Object.entries(REGION_LABELS) as [Region, string][];

/**
 * "어느 동네에서 찾을까요?"(확정안 Sheet d): 한 줄씩 동네, 고른 줄에 파란 ✓. 확정안은 한 시의 구만 있어,
 * 운영은 시·도를 먼저 고르면 그 시·군·구가 같은 판에 이어진다("‹ 시·도 다시 고르기"). 확정안의 줄마다 건수는 지도가 보이는 네모로 세어 뺀다.
 */
export function MapTownSheet({
  region,
  sggs,
  onPick,
  onClose,
}: {
  region: Region | "";
  /** 지금 고른 시·군·구들(목록에서 여럿 골라 왔을 수 있다 — 그때 "○○ 전체"에 ✓ 를 켜지 않는다) */
  sggs: string[];
  onPick: (region: Region | "", sgg: string) => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState<Region | "">(region);
  const rows: { id: string; label: string; on: boolean; pick: () => void; drill?: boolean }[] = at
    ? [
        { id: "*", label: `${REGION_LABELS[at]} 전체`, on: region === at && sggs.length === 0, pick: () => onPick(at, "") },
        ...(SIGUNGU_BY_REGION[at] ?? []).map((name) => ({ id: name, label: name, on: region === at && sggs.includes(name), pick: () => onPick(at, name) })),
      ]
    : [
        { id: "*", label: "전국", on: !region, pick: () => onPick("", "") },
        ...REGIONS.map(([id, label]) => ({ id, label, on: region === id, pick: () => setAt(id), drill: true })),
      ];
  return (
    <AppSheet label="어느 동네에서 찾을까요?" onClose={onClose} className="max-h-[85dvh] overflow-y-auto overscroll-contain px-5 pt-7 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">어느 동네에서 찾을까요?</h2>
          {at && (
            <button type="button" onClick={() => setAt("")} className="-ml-1 mt-2 flex h-11 items-center gap-0.5 text-body-2 font-medium text-slate-600">
              <ChevronLeft className="size-5" aria-hidden />
              시·도 다시 고르기
            </button>
          )}
          <ul className={cn("divide-y divide-border", at ? "mt-1" : "mt-3")}>
            {rows.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  aria-pressed={o.on}
                  onClick={() => {
                    o.pick();
                    if (!o.drill) close();
                  }}
                  className={cn("flex h-15 w-full items-center gap-3 text-left text-body-1 text-slate-900", o.on && "font-semibold")}
                >
                  <span className="flex-1">{o.label}</span>
                  <Check className={cn("size-6 shrink-0 text-baro-blue", !o.on && "invisible")} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </AppSheet>
  );
}
