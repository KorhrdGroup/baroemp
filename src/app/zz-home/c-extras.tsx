"use client";

import { type ReactNode, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bell, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryLabel, zzUrl } from "./categories";
import { DISTRICTS, HOME, type Row } from "./data";
import { StaticMap } from "./map";
import { SheetFrame } from "./motion";
import { read, subscribe, write } from "./toast";

/*
  C 안을 당근답게 키운 셋(12/2): 내 동네 범위 · 키워드 알림 · 최근 본 공고와 비슷한 공고.
  모두 sessionStorage 에 두는 흉내다(탭을 닫으면 처음으로). 실제 알림은 가지 않는다.
*/

function Panel({ title, sub, onClose, children }: { title: string; sub: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  return (
    <SheetFrame label={title} onClose={onClose} closeButton={false} className="max-h-[90dvh] overflow-y-auto overscroll-contain px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
      <>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-title-3 font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-body-2 break-keep text-slate-600">{sub}</p>
          </div>
          <button type="button" onClick={close} aria-label="닫기" className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-600">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        {children(close)}
      </>
      )}
    </SheetFrame>
  );
}

/* ── 1. 내 동네 범위: 당근의 "내 동네 설정"처럼 집에서 얼마나 먼 공고까지 피드에 둘지 ── */

export const RANGES = [1, 3, 5, 10];
const RANGE_KEY = "zz-range";
export const useRange = () => useSyncExternalStore(subscribe, () => Number(read(RANGE_KEY) ?? 3), () => 3);
const setRange = (km: number) => write(RANGE_KEY, String(km));
/** 범위마다 원이 지도 안에 들어오는 확대 단계. */
const ZOOM: Record<number, number> = { 1: 13, 3: 12, 5: 11, 10: 10 };
const metersPerPx = (z: number) => (156543.03 * Math.cos((HOME.lat * Math.PI) / 180)) / 2 ** z;

export function RangeSheet({ jobs, onClose }: { jobs: Row[]; onClose: () => void }) {
  const range = useRange();
  const inRange = jobs.filter((j) => j.km <= range);
  const towns = DISTRICTS.filter((d) => inRange.some((j) => j.district === d));
  const z = ZOOM[range];
  const r = (range * 1000) / metersPerPx(z);
  return (
    <Panel title="내 동네 범위" sub="집에서 얼마나 먼 공고까지 볼까요?" onClose={onClose}>
      {(close) => (
      <>
      <StaticMap lat={HOME.lat} lng={HOME.lng} showHome pin={false} z={z} className="mt-4 h-56 rounded-2xl">
        <span className="absolute rounded-full border-2 border-slate-800 bg-slate-800/10" style={{ left: "50%", top: "50%", width: r * 2, height: r * 2, transform: "translate(-50%, -50%)" }} />
      </StaticMap>
      <div role="radiogroup" aria-label="범위" className="mt-4 grid grid-cols-4 gap-2">
        {RANGES.map((km) => (
          <button
            key={km}
            type="button"
            role="radio"
            aria-checked={km === range}
            onClick={() => setRange(km)}
            className={cn("h-12 rounded-xl border text-body-1", km === range ? "border-slate-800 bg-slate-800 font-semibold text-white" : "border-slate-300 font-medium text-slate-800")}
          >
            {km}km
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between px-1 text-body-3 text-slate-500" aria-hidden>
        <span>가까운 동네</span>
        <span>먼 동네</span>
      </div>
      <p className="mt-4 text-body-1 break-keep text-slate-800">
        집에서 {range}km 안 · {towns.join(" · ") || "공고 없음"}
        <br />
        <span className="font-semibold text-slate-900">공고 {inRange.length.toLocaleString("ko-KR")}건</span>
      </p>
      <button type="button" onClick={close} className="mt-5 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
        이 범위로 보기
      </button>
      </>
      )}
    </Panel>
  );
}

/* ── 2. 키워드 알림: 이 말이 들어간 새 공고가 범위 안에 올라오면 알려 준다(당근 키워드 알림) ── */

const KW_KEY = "zz-keywords";
export function useKeywords(): string[] {
  const raw = useSyncExternalStore(subscribe, () => read(KW_KEY) ?? "", () => "");
  return raw.split(",").filter(Boolean);
}
export function toggleKeyword(kw: string) {
  const word = kw.replace(/,/g, " ").trim();
  if (!word) return;
  const list = (read(KW_KEY) ?? "").split(",").filter(Boolean);
  write(KW_KEY, (list.includes(word) ? list.filter((k) => k !== word) : [...list, word]).join(","));
}
const matches = (r: Row, kw: string) => r.title.includes(kw) || (r.category !== null && categoryLabel(r.category).includes(kw));

/** 피드 맨 위 한 줄: 직종을 골라 보는 중이면 그 직종 새 공고 알림을 권한다. */
export function KeywordAsk({ kw }: { kw: string }) {
  const on = useKeywords().includes(kw);
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl bg-baro-field py-3 pr-3 pl-4">
      <Bell className="size-5 shrink-0 text-slate-700" aria-hidden />
      <p className="min-w-0 flex-1 text-body-2 font-medium break-keep text-slate-900">{on ? `${kw} 새 공고가 올라오면 알려 드려요` : `${kw} 새 공고 알림 받기`}</p>
      <button
        type="button"
        aria-pressed={on}
        onClick={() => toggleKeyword(kw)}
        className={cn("h-10 shrink-0 rounded-full border px-3.5 text-body-2", on ? "border-slate-300 font-medium text-slate-600" : "border-slate-800 bg-white font-semibold text-slate-900")}
      >
        {on ? "끄기" : "알림 받기"}
      </button>
    </div>
  );
}

const SUGGEST = ["요양보호사", "경비", "미화", "조리", "운전"];

export function KeywordSheet({ rows, onClose }: { rows: Row[]; onClose: () => void }) {
  const keywords = useKeywords();
  const [text, setText] = useState("");
  return (
    <Panel title="키워드 알림" sub="이 말이 들어간 새 공고가 내 동네 범위에 올라오면 알려 드려요." onClose={onClose}>
      {() => (
      <>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!keywords.includes(text.trim())) toggleKeyword(text);
          setText("");
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">알림 받을 말</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="예: 요양보호사"
            className="h-12 w-full rounded-xl bg-baro-field px-4 text-body-1 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none"
          />
        </label>
        <button type="submit" disabled={!text.trim()} className="h-12 shrink-0 rounded-xl bg-slate-800 px-5 text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
          등록
        </button>
      </form>
      {keywords.length === 0 ? (
        <div className="mt-5">
          <p className="text-body-2 text-slate-600">자주 찾는 말</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {SUGGEST.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => toggleKeyword(s)} className="h-10 rounded-full border border-slate-300 px-3.5 text-body-2 font-medium text-slate-800">
                  + {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {keywords.map((kw) => {
            const fresh = rows.filter((r) => r.age <= 1 && matches(r, kw)).length;
            return (
              <li key={kw} className="flex items-center gap-1">
                <Link href={zzUrl("c", false, { d: "all", q: kw })} className="flex min-h-15 min-w-0 flex-1 items-center gap-2 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-semibold text-slate-900">{kw}</span>
                    <span className="mt-0.5 block text-body-2 text-slate-600">오늘 · 어제 새 공고 {fresh}건</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
                </Link>
                <button type="button" onClick={() => toggleKeyword(kw)} aria-label={`${kw} 알림 끄기`} className="flex size-11 shrink-0 items-center justify-center text-slate-500">
                  <X className="size-5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </>
      )}
    </Panel>
  );
}

/* ── 3. 최근 본 공고: 상세를 열면 남기고(toast.tsx RememberView), 홈 피드에 "최근 본 공고와 비슷해요" 칸을 띄운다 ── */

/** 최근 본 공고와 같은 직종, 일하는 곳이 그 공고와 가까운 순. */
export function similarTo(seen: Row | undefined, rows: Row[], count = 10): Row[] {
  if (!seen?.category) return [];
  const d = (r: Row) => (r.lat - seen.lat) ** 2 + ((r.lng - seen.lng) * 0.8) ** 2;
  return rows
    .filter((r) => r.id !== seen.id && r.category === seen.category)
    .sort((a, b) => d(a) - d(b))
    .slice(0, count);
}
