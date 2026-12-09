"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Hourglass, Landmark, List as ListIcon, type LucideIcon, Map as MapIcon, RotateCcw, Search, SlidersHorizontal, Sun, Sunrise, Sunset, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORIES, categoryLabel, recommend, zzUrl } from "./categories";
import type { Row } from "./data";
import { CategoryIcon, FeedItem, JobCard, JobItem, scrollToTop, Sheet, TabBar } from "./parts";
import { DirectCard } from "./direct";
import { MapScreen } from "./map";
import { Art } from "./duck";
import { useAssessTop } from "./assessment";
import { SheetFrame } from "./motion";
import { LIST_KEY } from "./remember";

export interface ListProps {
  isNew: boolean;
  jobs: Row[];
  city: string;
  districts: string[];
  /** 주소의 시안 이름. 확정안(final)은 B 목록 · C 지도를 쓰면서 링크는 final 에 머문다 */
  v?: string;
}

const PAGE = 12;
const n = (v: number) => v.toLocaleString("ko-KR");

/** 고른 조건을 주소에 적는다 - 공고를 보고 뒤로 돌아와도 그대로이게. */
function useListParams(v: string, isNew: boolean) {
  const sp = useSearchParams();
  useEffect(() => {
    try {
      sessionStorage.setItem(LIST_KEY + zzUrl(v, isNew), location.pathname + location.search);
    } catch {}
  }, [sp, v, isNew]);
  function set(patch: Record<string, string | null>) {
    const next = new URLSearchParams(location.search);
    for (const [k, val] of Object.entries(patch)) {
      if (val === null) next.delete(k);
      else next.set(k, val);
    }
    history.replaceState(null, "", next.size ? `?${next}` : location.pathname);
  }
  return { get: (key: string) => sp.get(key), set };
}

/* ---------- 거르기 ---------- */

export const HOURS = [
  { id: "all", label: "모든 시간" },
  { id: "morning", label: "오전만 (오후 1시 전에 끝나요)" },
  { id: "afternoon", label: "오후만 (낮 12시 넘어 시작해요)" },
  { id: "full", label: "하루 종일" },
  { id: "short", label: "하루 4시간 이하" },
];
const hoursLabel = (h: string) => (h === "all" ? "근무시간" : (HOURS.find((o) => o.id === h)?.label.split(" (")[0] ?? "근무시간"));

export const SORTS = [
  { id: "rec", label: "추천순" },
  { id: "near", label: "가까운 순" },
  { id: "new", label: "새로 올라온 순" },
  { id: "closing", label: "마감 빠른 순" },
];

interface Filters {
  d: string;
  c: string;
  h: string;
  w: string;
  q: string;
  /** 공공 일자리만 */
  p: boolean;
}

const byTown = (jobs: Row[], d: string) => (d === "all" ? jobs : jobs.filter((j) => j.district === d));
const byCategory = (jobs: Row[], c: string) => (c === "all" ? jobs : jobs.filter((j) => j.category === c));
const byHours = (jobs: Row[], h: string) => (h === "all" ? jobs : h === "short" ? jobs.filter((j) => j.short) : jobs.filter((j) => j.band === h));
const byWork = (jobs: Row[], w: string) => (w === "all" ? jobs : jobs.filter((j) => j.workType === w));
const byText = (jobs: Row[], q: string) => (q ? jobs.filter((j) => `${j.title} ${j.company}`.includes(q)) : jobs);

function applyFilters(jobs: Row[], f: Filters, skip?: keyof Filters): Row[] {
  let rows = jobs;
  if (skip !== "d") rows = byTown(rows, f.d);
  if (skip !== "c") rows = byCategory(rows, f.c);
  if (skip !== "h") rows = byHours(rows, f.h);
  if (skip !== "w") rows = byWork(rows, f.w);
  if (skip !== "q") rows = byText(rows, f.q);
  if (f.p) rows = rows.filter((r) => r.isPublic);
  return rows;
}

/** "가까운 순"은 집에서의 거리(km). 좌표가 들어오기 전까지는 임시 거리다. */
function sortRows(rows: Row[], s: string): Row[] {
  if (s === "rec") return recommend(rows);
  if (s === "closing") return [...rows].sort((a, b) => a.left - b.left);
  if (s === "near") return [...rows].sort((a, b) => a.km - b.km);
  return rows;
}

const townName = (city: string, d: string) => (d === "all" ? `${city} 전체` : `${city} ${d}`);

/** 고르기 판에 넣을 줄. 다른 조건은 그대로 두고 이 조건만 바꿨을 때 몇 건인지 함께 보인다. */
function options(props: ListProps, f: Filters, key: "d" | "c" | "h" | "w") {
  const base = applyFilters(props.jobs, f, key);
  if (key === "d") return ["all", ...props.districts].map((d) => ({ id: d, label: townName(props.city, d), count: byTown(base, d).length }));
  if (key === "c") return CATEGORIES.map(({ id, label }) => ({ id, label: id === "all" ? "모든 직종" : label, count: byCategory(base, id).length }));
  if (key === "h") return HOURS.map(({ id, label }) => ({ id, label, count: byHours(base, id).length }));
  const types = [...new Set(props.jobs.map((j) => j.workType))].filter(Boolean);
  return ["all", ...types].map((t) => ({ id: t, label: t === "all" ? "모든 근무 형태" : t, count: byWork(base, t).length }));
}

const SHEET_TITLE = { d: "어느 동네에서 찾을까요?", c: "어떤 일을 찾을까요?", h: "언제 일하고 싶으세요?", w: "어떤 근무 형태를 볼까요?", s: "어떤 순서로 볼까요?" };
type SheetKey = keyof typeof SHEET_TITLE;

/** 세 목록이 함께 쓰는 조건 · 고르기 판. */
function useFilters(v: string, props: ListProps, defaults: { s: string | ((get: (key: string) => string | null) => string) }) {
  const { isNew, districts } = props;
  const { get, set } = useListParams(v, isNew);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [limit, setLimit] = useState(PAGE);
  // 검색어는 글자마다 주소를 거쳐 돌아오면 한글 조합이 깨져, 화면 값을 따로 두고 주소에는 적기만 한다.
  const [q, setQ] = useState(get("q") ?? "");
  const f: Filters = {
    d: get("d") ?? (isNew ? "all" : districts[0]),
    c: get("c") ?? "all",
    h: get("h") ?? "all",
    w: get("w") ?? "all",
    q,
    p: get("p") === "1",
  };
  const s = get("s") ?? (typeof defaults.s === "function" ? defaults.s(get) : defaults.s);
  const pick = (patch: Record<string, string | null>) => {
    set(patch);
    setLimit(PAGE);
  };
  const search = (text: string) => {
    setQ(text);
    pick({ q: text || null });
  };
  const reset = () => {
    setQ("");
    pick({ d: "all", c: null, h: null, w: null, q: null, p: null });
  };
  const sheetEl =
    sheet &&
    (sheet === "s" ? (
      <Sheet title={SHEET_TITLE.s} options={SORTS} value={s} onPick={(id) => pick({ s: id })} onClose={() => setSheet(null)} />
    ) : (
      <Sheet title={SHEET_TITLE[sheet]} options={options(props, f, sheet)} value={f[sheet]} onPick={(id) => pick({ [sheet]: id })} onClose={() => setSheet(null)} />
    ));
  return { get, f, s, pick, search, reset, limit, more: () => setLimit((x) => x + PAGE), setSheet, sheetEl };
}

function SearchField({ value, onChange, className }: { value: string; onChange: (text: string) => void; className?: string }) {
  return (
    <label className={cn("flex h-13 items-center gap-2 rounded-2xl bg-baro-field px-4 has-[input:focus-visible]:outline-[3px] has-[input:focus-visible]:outline-baro-blue", className)}>
      <Search className="size-6 shrink-0 text-slate-600" aria-hidden />
      <span className="sr-only">공고 검색</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="예: 요양보호사, 주간"
        className="h-full min-w-0 flex-1 bg-transparent text-body-1 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none"
      />
      {value && (
        <button type="button" aria-label="검색어 지우기" onClick={() => onChange("")} className="-mr-2 flex size-11 items-center justify-center text-slate-600">
          <X className="size-5" aria-hidden />
        </button>
      )}
    </label>
  );
}

function Pill({ label, on, onClick, className }: { label: string; on: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-11 shrink-0 items-center gap-1 rounded-full border bg-white pr-3 pl-4 text-body-2 whitespace-nowrap",
        on ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-800",
        className,
      )}
    >
      {label}
      <ChevronDown className="size-4" aria-hidden />
    </button>
  );
}

function Empty({ text, onReset }: { text: string; onReset: () => void }) {
  return (
    <div className="px-5 py-14 text-center">
      <p className="text-body-1 font-semibold break-keep text-slate-900">{text}</p>
      <button type="button" onClick={onReset} className="mt-5 h-14 rounded-xl bg-baro-blue px-7 text-body-1 font-semibold text-white">
        조건 모두 풀기
      </button>
    </div>
  );
}

function More({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 h-14 w-full rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800">
      공고 더 보기
    </button>
  );
}

/** 목록 · 지도 바꾸기. 지도인지는 주소(m=map)에 적어, 공고를 보고 뒤로 와도 지도 그대로. */
function useMapMode(get: (key: string) => string | null, pick: (patch: Record<string, string | null>) => void) {
  const on = get("m") === "map";
  return { on, toggle: () => pick({ m: on ? null : "map" }) };
}

/** 지도 위에 뜨는 흰 막대(그림자). */
const FLOAT = "pointer-events-auto rounded-2xl bg-white shadow-[0_2px_10px_rgba(0,0,0,0.14)]";

/* ---------- A. 지금 바로취업 고도화 ---------- */

/**
 * A 의 위쪽 탭(홈 · 목록 같이): 기획안 18쪽의 넷(추천 · 집 근처 · 시간제 · 공공 일자리). 360 폭에서도 넷이 한 줄에 다 보인다.
 * 처음 온 사람은 집을 모르니 "집 근처"를 뺀다.
 */
export const A_TABS = [
  { id: "rec", label: "추천" },
  { id: "near", label: "집 근처" },
  { id: "part", label: "시간제" },
  { id: "public", label: "공공 일자리" },
];
export const aTabs = (isNew: boolean) => (isNew ? A_TABS.filter((t) => t.id !== "near") : A_TABS);
export const NEAR_KM = 3;

/**
 * 탭으로 거른다(차례는 바꾸지 않는다, 정렬은 따로).
 * 추천 = 모든 공고. 회원이면 희망 직종(요양보호) 공고를 앞에 모은다. 집 근처 = 3km 안. 시간제 = 파트타임이거나 하루 4시간 이하.
 */
export function byTab(rows: Row[], t: string, isNew = false): Row[] {
  if (t === "near") return rows.filter((r) => r.km <= NEAR_KM);
  if (t === "part") return rows.filter((r) => r.workType === "파트타임" || r.short);
  if (t === "public") return rows.filter((r) => r.isPublic);
  return isNew ? rows : [...rows.filter((r) => r.category === "care_worker"), ...rows.filter((r) => r.category !== "care_worker")];
}

/**
 * A. 지금 일자리 찾기 화면의 차례(탭 → 검색 → 거르기 → 건수 · 정렬 → 목록)를 그대로 두고 다듬었다.
 * 쪽 번호 대신 "더 보기", 근무시간 거르기와 "전체 ○건 중 조건에 맞는 ○건"을 더했다.
 */
/** 내려 보면 true, 조금(6px 넘게)만 올려도 false. 맨 위 근처(80px 안)에서는 늘 false. A · C 일자리 머리를 접는 데 쓴다. */
/**
 * 위로 가기(A · B 목록): 두 화면쯤 내려가면 오른쪽 아래(아래 탭 위)에 흰 동그라미 ↑ 가 떠오른다. 맨 위에선 숨김.
 * 앱이라 아이폰의 상태 표시줄 누르기를 모르는 사람 · 안드로이드를 위해(12/3). 파랑은 쓰지 않는다.
 */
function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const check = () => setShow(window.scrollY > window.innerHeight * 2);
    const id = requestAnimationFrame(check);
    window.addEventListener("scroll", check, { passive: true });
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("scroll", check);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl justify-end px-4">
      <button
        type="button"
        aria-label="맨 위로"
        onClick={scrollToTop}
        className={cn(
          "pointer-events-auto flex size-12 items-center justify-center rounded-full border border-border bg-white text-slate-800 shadow-md transition-[opacity,translate] duration-200",
          show ? "opacity-100" : "invisible translate-y-2 opacity-0",
        )}
      >
        <ArrowUp className="size-5" strokeWidth={2.2} aria-hidden />
      </button>
    </div>
  );
}

/**
 * C 피드 끝: 당근처럼 끝 가까이(한 화면쯤 전) 내려가면 다음 공고가 저절로 붙는다("더 보기" 단추 없음, 12/3).
 * 목록 끝의 pb-24 여백 안에 놓인다. 붙고 나서 다시 그릴 때마다 새로 달려, 아직 보이면 한 번 더 부른다(화면이 찰 때까지).
 */
function AutoMore({ onMore }: { onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es[0]?.isIntersecting && onMore(), { rootMargin: "0px 0px 800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [onMore]);
  return <div ref={ref} aria-hidden className="-mt-24 h-px" />;
}

function useScrollFold() {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (y < 80) setFolded(false);
      else if (y > last + 6) setFolded(true);
      else if (y < last - 6) setFolded(false);
      else return;
      last = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return folded;
}

/**
 * A 의 위에 붙는 검색 · 알약 줄. 내려 보면 검색 칸(위 여백 12px + 칸 52px = 4rem)만큼 화면 위로 밀어 올려
 * 알약 줄만 남기고, 올리면 다시 내려온다. 높이는 그대로라 목록이 들썩이지 않는다. 붙어 있는 동안에만 아래에 얇은 줄.
 */
function StickyFold({ fold, children }: { fold: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const folded = useScrollFold();
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const on = () => setStuck((ref.current?.getBoundingClientRect().top ?? 1) <= 0);
    const id = requestAnimationFrame(on);
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("scroll", on);
    };
  }, []);
  return (
    <div ref={ref} className={cn("sticky z-30 border-b bg-white pt-3 transition-[top,border-color] duration-200 ease-out", folded ? "-top-16" : "top-0", stuck ? "border-border" : "border-transparent")}>
      <div inert={folded && stuck}>{fold}</div>
      {children}
    </div>
  );
}

export function ListA(props: ListProps) {
  const { isNew, jobs, city } = props;
  const { get, f, s, pick, search, reset, limit, more, setSheet, sheetEl } = useFilters("a", props, { s: (get) => (get("t") === "near" ? "near" : "rec") }); // 집 근처 탭은 가까운 순부터
  const tabs = aTabs(isNew);
  const t = tabs.find((o) => o.id === get("t"))?.id ?? tabs[0].id;
  const rows = byTab(sortRows(applyFilters(jobs, f), s), t, isNew);
  const map = useMapMode(get, pick);
  const [tabSheet, setTabSheet] = useState(false);

  // 지도: 위에 "‹ 목록" + 검색 칸 막대, 그 아래 떠 있는 알약(묶음 · 지역 · 직종 · 근무시간 · 근무 형태). 판에는 공고 줄.
  if (map.on)
    return (
      <>
        <MapScreen
          look="a"
          rows={rows}
          showHome={!isNew}
          areaLabel="지도 안 공고"
          top={
            <>
              <div className={cn(FLOAT, "mx-4 mt-3 flex items-center gap-1 p-1")}>
                <button type="button" onClick={map.toggle} className="flex h-12 shrink-0 items-center pr-2 text-body-2 font-medium text-slate-800">
                  <ChevronLeft className="size-6" aria-hidden />
                  목록
                </button>
                <SearchField value={f.q} onChange={search} className="h-12 min-w-0 flex-1" />
              </div>
              <div className="scrollbar-hidden pointer-events-auto flex gap-2 overflow-x-auto px-4 pt-2.5 pb-3">
                <Pill label={tabs.find((o) => o.id === t)?.label ?? "추천"} on={t !== "rec"} onClick={() => setTabSheet(true)} className="shadow-md" />
                <Pill label={f.d === "all" ? "지역" : f.d} on={f.d !== "all"} onClick={() => setSheet("d")} className="shadow-md" />
                <Pill label={f.c === "all" ? "직종" : categoryLabel(f.c)} on={f.c !== "all"} onClick={() => setSheet("c")} className="shadow-md" />
                <Pill label={hoursLabel(f.h)} on={f.h !== "all"} onClick={() => setSheet("h")} className="shadow-md" />
                <Pill label={f.w === "all" ? "근무 형태" : f.w} on={f.w !== "all"} onClick={() => setSheet("w")} className="shadow-md" />
              </div>
            </>
          }
          list={(shown) => (
            <ul className="divide-y divide-border px-5">
              {shown.map((job) => (
                <JobItem key={job.id} job={job} />
              ))}
            </ul>
          )}
          empty={<Empty text="조건에 맞는 공고가 없어요" onReset={reset} />}
        />
        <TabBar v="a" isNew={isNew} current="일자리" />
        {sheetEl}
        {tabSheet && <Sheet title="어떤 공고를 볼까요?" options={tabs} value={t} onPick={(id) => pick({ t: id })} onClose={() => setTabSheet(false)} />}
      </>
    );

  return (
    <div className="mx-auto max-w-xl bg-white pt-[env(safe-area-inset-top)]">
      <div className="flex items-center justify-between gap-3 pt-5 pr-4 pl-5">
        <h1 className="text-title-1 font-bold tracking-[-0.02em] text-slate-900">일자리 찾기</h1>
        <button type="button" onClick={map.toggle} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-slate-300 px-4 text-body-2 font-medium text-slate-800">
          <MapIcon className="size-5" aria-hidden />
          지도로 보기
        </button>
      </div>
      <nav aria-label="공고 묶음" className="scrollbar-hidden mt-2 flex overflow-x-auto border-b border-border px-3">
        {tabs.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.id === t}
            onClick={() => pick({ t: o.id })}
            className={cn("h-13 shrink-0 border-b-2 px-3 text-body-1 whitespace-nowrap", o.id === t ? "border-baro-blue font-semibold text-slate-900" : "border-transparent font-medium text-slate-600")}
          >
            {o.label}
          </button>
        ))}
      </nav>
      <StickyFold fold={<SearchField value={f.q} onChange={search} className="mx-5" />}>
        <div className="scrollbar-hidden flex gap-2 overflow-x-auto px-5 py-3">
          <Pill label={f.d === "all" ? "지역" : f.d} on={f.d !== "all"} onClick={() => setSheet("d")} />
          <Pill label={f.c === "all" ? "직종" : categoryLabel(f.c)} on={f.c !== "all"} onClick={() => setSheet("c")} />
          <Pill label={hoursLabel(f.h)} on={f.h !== "all"} onClick={() => setSheet("h")} />
          <Pill label={f.w === "all" ? "근무 형태" : f.w} on={f.w !== "all"} onClick={() => setSheet("w")} />
        </div>
      </StickyFold>
      <div className="flex items-center justify-between gap-3 border-t border-border px-5 pt-3">
        <p className="text-body-2 font-medium text-slate-700" aria-live="polite">
          {city} 전체 {n(jobs.length)}건 중 <strong className="text-body-1 font-semibold text-slate-900">조건에 맞는 {n(rows.length)}건</strong>
        </p>
        <button type="button" onClick={() => setSheet("s")} className="flex h-12 shrink-0 items-center gap-1 text-body-2 font-medium text-slate-700">
          {SORTS.find((o) => o.id === s)?.label}
          <ChevronDown className="size-4" aria-hidden />
        </button>
      </div>
      {rows.length === 0 ? (
        <Empty text="조건에 맞는 공고가 없어요" onReset={reset} />
      ) : (
        <div className="px-5 pb-8">
          <ul key={`${t}-${s}-${JSON.stringify(f)}`} className="zz-swap divide-y divide-border">
            {rows.slice(0, limit).map((job) => (
              <JobItem key={job.id} job={job} />
            ))}
          </ul>
          {rows.length > limit && <More onClick={more} />}
        </div>
      )}
      <ToTop />
      <TabBar v="a" isNew={isNew} current="일자리" />
      {sheetEl}
    </div>
  );
}

/* ---------- B. 고워크 형식 ---------- */

const B_SORTS = [
  { id: "rec", label: "추천" },
  { id: "near", label: "가까운" },
  { id: "new", label: "최신" },
  { id: "closing", label: "마감" },
];
const short = (label: string) => label.split(" (")[0];

/** B 의 조건 바꾸기: 화면 전체를 덮는 판에 동네 · 업무 · 근무시간 · 근무 형태를 모두 펼쳐 두고, 고르는 대로 건수가 바뀐다. */
function FilterSheet({ props, f, onApply, onClose }: { props: ListProps; f: Filters; onApply: (draft: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(f);
  const count = applyFilters(props.jobs, draft).length;
  const types = [...new Set(props.jobs.map((j) => j.workType))].filter(Boolean);
  const sections: { key: "d" | "c" | "h" | "w"; title: string; opts: { id: string; label: string }[] }[] = [
    { key: "d", title: "동네", opts: ["all", ...props.districts].map((d) => ({ id: d, label: d === "all" ? `${props.city} 전체` : d })) },
    { key: "c", title: "업무", opts: CATEGORIES.map((c) => ({ id: c.id, label: c.id === "all" ? "모든 업무" : c.label })) },
    { key: "h", title: "근무시간", opts: HOURS.map((h) => ({ id: h.id, label: short(h.label) })) },
    { key: "w", title: "근무 형태", opts: ["all", ...types].map((t) => ({ id: t, label: t === "all" ? "모든 형태" : t })) },
  ];
  const chip = (on: boolean) =>
    cn("h-11 rounded-full border px-4 text-body-2 whitespace-nowrap", on ? "border-baro-blue bg-baro-blue-50 font-semibold text-baro-blue" : "border-slate-300 bg-white font-medium text-slate-800");

  return (
    <SheetFrame label="조건 바꾸기" onClose={onClose} page className="pt-[env(safe-area-inset-top)]">
      {(close) => (
      <>
      <div className="mx-auto flex h-14 w-full max-w-xl items-center justify-between pr-2 pl-5">
        <h2 className="text-title-3 font-semibold text-slate-900">조건 바꾸기</h2>
        <button type="button" onClick={close} aria-label="닫기" className="flex size-12 items-center justify-center text-slate-700">
          <X className="size-6" aria-hidden />
        </button>
      </div>
      <div className="mx-auto w-full max-w-xl flex-1 space-y-7 overflow-y-auto px-5 pt-3 pb-6">
        {sections.map((sec) => (
          <section key={sec.key}>
            <h3 className="text-body-1 font-semibold text-slate-900">{sec.title}</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {sec.opts.map((o) => (
                <button key={o.id} type="button" aria-pressed={draft[sec.key] === o.id} onClick={() => setDraft({ ...draft, [sec.key]: o.id })} className={chip(draft[sec.key] === o.id)}>
                  {o.label}
                </button>
              ))}
            </div>
          </section>
        ))}
        <section>
          <h3 className="text-body-1 font-semibold text-slate-900">더 보기</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" aria-pressed={draft.p} onClick={() => setDraft({ ...draft, p: !draft.p })} className={chip(draft.p)}>
              공공 일자리만
            </button>
          </div>
        </section>
      </div>
      <div className="mx-auto flex w-full max-w-xl gap-2 border-t border-border px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => setDraft({ ...draft, d: "all", c: "all", h: "all", w: "all", p: false })} className="flex h-14 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-body-1 font-medium text-slate-800">
          <RotateCcw className="size-5" aria-hidden />
          처음으로
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={() => {
            onApply(draft);
            close();
          }}
          className="h-14 flex-1 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-600"
        >
          {count === 0 ? "맞는 공고가 없어요" : `공고 ${n(count)}건 보기`}
        </button>
      </div>
      </>
      )}
    </SheetFrame>
  );
}

/**
 * B. 알약 줄 대신 "내 조건" 카드 하나: 지금 고른 조건을 한 줄로 읽어 주고, "조건 바꾸기"를 누르면 화면 전체 판에서 한꺼번에 고른다.
 * 정렬은 네 칸 나눔 단추. 검색은 머리의 돋보기를 눌러 연다. 공고는 큰 카드(급여 · 요일 · 시간, 찜하기 · 자세히 보기).
 */
export function ListB(props: ListProps) {
  const { isNew, jobs, city, v = "b" } = props;
  const { get, f, s, pick, search, reset, limit, more, sheetEl } = useFilters(v, props, { s: "near" });
  const [filter, setFilter] = useState(false);
  const [searching, setSearching] = useState(Boolean(f.q));
  const rows = sortRows(applyFilters(jobs, f), s);
  const map = useMapMode(get, pick);
  const summary = [
    f.d === "all" ? `${city} 전체` : f.d,
    f.c !== "all" && categoryLabel(f.c),
    f.h !== "all" && short(HOURS.find((h) => h.id === f.h)?.label ?? ""),
    f.w !== "all" && f.w,
    f.p && "공공 일자리",
  ].filter(Boolean);
  const filterSheet = filter && (
    <FilterSheet
      props={props}
      f={f}
      onApply={(d) => pick({ d: d.d, c: d.c === "all" ? null : d.c, h: d.h === "all" ? null : d.h, w: d.w === "all" ? null : d.w, p: d.p ? "1" : null })}
      onClose={() => setFilter(false)}
    />
  );

  // 확정안(12/4)의 지도는 C 지도. 같은 주소 조건(동네 · 직종 · 시간 · 검색어)을 그대로 이어 받는다
  if (map.on && v === "final") return <ListC {...props} />;
  // 지도: 위에 "내 조건" 막대 하나(‹ · 고른 조건 · 바꾸기). 판은 회색 바탕에 큰 카드.
  if (map.on)
    return (
      <>
        <MapScreen
          look="b"
          rows={rows}
          showHome={!isNew}
          areaLabel="이 지역 맞는 공고"
          sheetClassName="bg-baro-field"
          top={
            <div className={cn(FLOAT, "mx-4 mt-3 flex items-center gap-1 py-2 pr-2 pl-1")}>
              <button type="button" aria-label="목록으로" onClick={map.toggle} className="flex size-11 shrink-0 items-center justify-center text-slate-800">
                <ChevronLeft className="size-6" aria-hidden />
              </button>
              <span className="min-w-0 flex-1">
                <span className="block text-body-3 text-slate-600">내 조건</span>
                <span className="block truncate text-body-1 font-semibold text-slate-900">{summary.join(" · ")}</span>
              </span>
              <button type="button" onClick={() => setFilter(true)} className="flex h-11 shrink-0 items-center gap-1 rounded-xl bg-baro-field px-3 text-body-2 font-medium text-slate-800">
                <SlidersHorizontal className="size-4" aria-hidden />
                바꾸기
              </button>
            </div>
          }
          list={(shown) => (
            <div className="space-y-3 px-4">
              {shown.map((job) => (
                <JobCard key={job.id} job={job} v={v} />
              ))}
            </div>
          )}
          empty={<Empty text="조건에 맞는 공고가 없어요" onReset={reset} />}
        />
        <TabBar v={v} isNew={isNew} current="일자리" />
        {sheetEl}
        {filterSheet}
      </>
    );

  return (
    <div className={cn("mx-auto min-h-dvh max-w-xl bg-baro-field", v === "final" && "zz-tight")}>
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between pr-2 pl-5">
          <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">일자리</h1>
          <button type="button" aria-label="공고 검색" aria-expanded={searching} onClick={() => setSearching((x) => !x)} className="flex size-12 items-center justify-center text-slate-800">
            {searching ? <X className="size-6" aria-hidden /> : <Search className="size-6" aria-hidden />}
          </button>
        </div>
        {v === "final" ? (
          // 확정안(12/7): 검색 칸이 툭 튀어나오지 않게, 높이를 0 → 제 높이로 부드럽게 펼치고 접는다
          <div inert={!searching} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none", searching ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
            <div className="min-h-0 overflow-hidden">
              <div className="px-5 pt-1 pb-3">
                <SearchField value={f.q} onChange={search} className="bg-white" />
              </div>
            </div>
          </div>
        ) : (
          searching && <SearchField value={f.q} onChange={search} className="mx-5 mb-3 bg-white" />
        )}
      </header>
      <div className="px-5">
        {/* 확정안(12/7): 고워크식 큰 카드. 내 조건(파란 작은 글씨) · 맞는 공고 건수 · 3D 가방 · 조건 바꾸기 · 지도로 보기 */}
        {v === "final" ? (
          <section className="rounded-card bg-white p-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                {/* 고르지 않은 조건도 "모든 ○○"로 적어, 무슨 조건으로 찾았는지 한눈에(12/7) */}
                {/* 조건 사이 "·"는 각 조건 앞(왼쪽 여백)에 그리고, 줄을 바꾸면 줄 첫 조건의 "·"는 왼쪽 밖으로 밀려 잘리게 한다.
                    "영통구 · 모든 직종 · / 모든 시간"처럼 줄 끝에 "·"가 매달리지 않게(12/8 큰 글씨) */}
                <p className="overflow-hidden text-body-3 font-semibold break-keep text-baro-blue-600">
                  <span className="-ml-3 flex flex-wrap">
                  {[
                    f.d === "all" ? `${city} 전체` : f.d,
                    f.c !== "all" ? categoryLabel(f.c) : "모든 직종",
                    f.h !== "all" ? short(HOURS.find((h) => h.id === f.h)?.label ?? "") : "모든 시간",
                    f.w !== "all" && f.w,
                    f.p && "공공 일자리",
                  ]
                    .filter(Boolean)
                    .map((t) => (
                      // 조건 하나는 한 줄에(큰 글자에서 "모든 / 시간"처럼 끊기지 않게, 12/8)
                      <span key={String(t)} className="relative pl-3 whitespace-nowrap before:absolute before:left-0 before:w-3 before:text-center before:content-['·']">
                        {t}
                      </span>
                    ))}
                  </span>
                </p>
                <h2 className="mt-1 text-title-3 leading-[1.35] font-bold tracking-[-0.02em] text-slate-900" aria-live="polite">
                  {rows.length ? (
                    <>
                      맞는 공고가
                      <br />
                      {n(rows.length)}건 있어요
                    </>
                  ) : (
                    <>
                      이 조건에 맞는
                      <br />
                      공고가 없어요
                    </>
                  )}
                </h2>
              </div>
              <Art name="briefcase" priority className="size-20 shrink-0" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setFilter(true)} className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-baro-field text-body-2 font-semibold text-slate-800">
                <SlidersHorizontal className="size-4" aria-hidden />
                조건 바꾸기
              </button>
              <button type="button" onClick={map.toggle} className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-baro-field text-body-2 font-semibold text-slate-800">
                <MapIcon className="size-4" aria-hidden />
                지도로 보기
              </button>
            </div>
          </section>
        ) : (
          <>
        <section className="flex items-center gap-3 rounded-card bg-white py-4 pr-4 pl-5">
          <p className="min-w-0 flex-1">
            <span className="block text-body-3 text-slate-600">내 조건</span>
            <span className="mt-0.5 flex flex-wrap gap-x-1.5 text-body-1 font-semibold text-slate-900">
              {summary.map((t, i) => (
                <span key={String(t)} className="whitespace-nowrap">
                  {t}
                  {i < summary.length - 1 && " ·"}
                </span>
              ))}
            </span>
          </p>
          <button type="button" onClick={() => setFilter(true)} className="flex h-11 shrink-0 items-center gap-1 rounded-xl bg-baro-field px-3 text-body-2 font-medium text-slate-800">
            <SlidersHorizontal className="size-4" aria-hidden />
            바꾸기
          </button>
        </section>
        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="text-body-1 font-semibold text-slate-900" aria-live="polite">
            맞는 공고 {n(rows.length)}건
          </p>
          <button type="button" onClick={map.toggle} className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 text-body-2 font-medium text-slate-800">
            <MapIcon className="size-5" aria-hidden />
            지도
          </button>
        </div>
          </>
        )}
        <div role="group" aria-label="정렬" className="relative mt-3 grid grid-cols-4 rounded-xl bg-slate-200/70 p-1">
          {/* 확정안(12/7): 흰 바탕 하나가 고른 칸으로 좌우로 미끄러진다 */}
          {v === "final" && (
            <span
              aria-hidden
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(${Math.max(0, B_SORTS.findIndex((o) => o.id === s)) * 100}%)` }}
            />
          )}
          {B_SORTS.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.id === s}
              onClick={() => pick({ s: o.id })}
              className={cn(
                "h-10 rounded-lg text-body-2",
                v === "final" ? cn("relative transition-colors duration-300", o.id === s ? "font-semibold text-slate-900" : "font-medium text-slate-600") : o.id === s ? "bg-white font-semibold text-slate-900 shadow-sm" : "font-medium text-slate-600",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty text="조건에 맞는 공고가 없어요" onReset={reset} />
      ) : (
        <div key={`${s}-${JSON.stringify(f)}`} className="zz-swap space-y-4 px-5 pt-4 pb-8">
          {rows.slice(0, limit).map((job, i) => (
            <Fragment key={job.id}>
              <JobCard job={job} v={v} />
              {/* 확정안(12/8): 3번째 공고 뒤에 직업진단 카드 한 장. 웹 /jobs 의 진단 맞춤 공고 · 목록 사이 묶음과 같은 자리 */}
              {v === "final" && i === Math.min(2, rows.length - 1) && <AssessCard isNew={isNew} f={f} pick={pick} />}
              {/* 12/9: 첫 공고 뒤에 사장님 직접 공고(바로 지원) 한 장 */}
              {v === "final" && i === 0 && <DirectCard v={v} />}
            </Fragment>
          ))}
          {rows.length > limit && <More onClick={more} />}
        </div>
      )}
      <ToTop />
      <TabBar v={v} isNew={isNew} current="일자리" />
      {sheetEl}
      {filterSheet}
    </div>
  );
}

/**
 * 확정안 일자리 목록의 직업진단 카드(12/8). 출석 · 상담 카드와 같은 모양(그림 + 위 작은 파란 글씨 + 아래 굵은 글씨).
 * 진단 전이면 진단으로, 받았으면 맨 위 추천 직업의 공고로 목록을 좁힌다. 이미 그 직업을 보고 있으면 결과 화면으로
 */
function AssessCard({ isNew, f, pick }: { isNew: boolean; f: Filters; pick: (patch: Record<string, string | null>) => void }) {
  const top = useAssessTop(isNew);
  const result = `/zz-home/final/assessment${isNew ? "?who=new" : ""}`;
  const showing = top && (top.q ? f.q === top.q : f.c === top.cat && !f.q);
  const inner = (
    <>
      <Art name="assess" className="size-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-baro-blue-600">{!top ? "어떤 일이 맞을지 모르겠다면" : showing ? "진단에서 잘 맞았던 일이에요" : "직업진단에서 잘 맞았던 일"}</span>
        <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">{!top ? "직업진단 받기 · 약 3~5분" : showing ? "직업진단 결과 다시 보기" : `${top.name} 공고만 보기`}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-600" aria-hidden />
    </>
  );
  const cls = "flex w-full items-center gap-4 rounded-card bg-white p-5 text-left";
  return !top || showing ? (
    <Link href={result} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={() => pick(top.q ? { q: top.q, c: null } : { c: top.cat, q: null })} className={cls}>
      {inner}
    </button>
  );
}

/* ---------- C. 당근 형식 ---------- */

/**
 * C 일자리 머리. 위 줄(동네 ▾ · 돋보기 · 검색 칸)은 늘 보이고, 아래(직종 그림 · 칩)는
 * 내려 보면 위 줄 뒤로 접히고 조금만 올려도 다시 나온다. 머리를 화면에 띄워 두고 같은 높이의 빈칸을 깔아서
 * 접고 펼 때 목록이 들썩이지 않는다.
 */
function FoldHeader({ top, children }: { top: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(212);
  const folded = useScrollFold();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <header ref={ref} className="pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto max-w-xl">
        <div className={cn("pointer-events-auto relative z-10 border-b bg-white pt-[env(safe-area-inset-top)] transition-colors duration-200", folded ? "border-border" : "border-transparent")}>{top}</div>
        <div inert={folded} className={cn("pointer-events-auto -mt-px bg-white transition-transform duration-200 ease-out", folded && "-translate-y-full")}>
          {children}
        </div>
      </header>
      <div aria-hidden style={{ height }} />
    </>
  );
}

/**
 * C. 홈과 같은 머리(동네 이름 ▾ · 돋보기)에, 직종 그림 한 줄과 바로 켜고 끄는 작은 칩 한 줄.
 * 펼치는 고르기 판 없이 눌러서 바로 거른다(근무시간 · 공공 일자리). 건수 대신 "가까운 순 ▾"만 작게. 피드는 그림 · 제목 · 동네 · 거리.
 */
export function ListC(props: ListProps) {
  const { isNew, jobs, city, v = "c" } = props;
  const { get, f, s, pick, search, reset, limit, more, setSheet, sheetEl } = useFilters(v, props, { s: "near" });
  const [searching, setSearching] = useState(Boolean(f.q));
  const rows = sortRows(applyFilters(jobs, f), s);
  const map = useMapMode(get, pick);
  const quick = [
    ...HOURS.filter((h) => h.id !== "all").map((h) => ({ id: `h:${h.id}`, label: short(h.label), on: f.h === h.id, toggle: () => pick({ h: f.h === h.id ? null : h.id }) })),
    { id: "p", label: "공공 일자리", on: f.p, toggle: () => pick({ p: f.p ? null : "1" }) },
  ];
  const town = f.d === "all" ? `${city} 전체` : f.d;
  // 지도 위 알약 앞 작은 그림(12/9, 글자만이라 밋밋해서). 다 파라면 단조로워 저마다 어울리는 색으로. 목록 화면 알약은 그대로
  const quickIcon: Record<string, { Icon: LucideIcon; color: string }> = {
    "h:morning": { Icon: Sunrise, color: "text-amber-500" },
    "h:afternoon": { Icon: Sunset, color: "text-orange-600" },
    "h:full": { Icon: Sun, color: "text-red-500" },
    "h:short": { Icon: Hourglass, color: "text-violet-500" },
    p: { Icon: Landmark, color: "text-emerald-600" },
  };

  // 지도: 당근 동네지도처럼 위에 둥근 검색 막대(동네 ▾ | 검색)와 떠 있는 칩, 판 맨 위에 직종 그림 칸, 판 위에 떠 있는 "목록" 단추.
  if (map.on)
    return (
      <>
        <MapScreen
          look="c"
          rows={rows}
          showHome={!isNew}
          areaLabel="이 근처 공고"
          top={
            <>
              <div className={cn(FLOAT, "mx-4 mt-3 flex h-14 items-center rounded-full pr-1")}>
                <button type="button" onClick={() => setSheet("d")} className="flex h-full shrink-0 items-center gap-0.5 pr-3 pl-5 text-body-1 font-semibold text-slate-900">
                  {town}
                  <ChevronDown className="size-5 text-slate-600" aria-hidden />
                </button>
                <span aria-hidden className="h-5 w-px shrink-0 bg-slate-200" />
                <label className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3">
                  <Search className="size-5 shrink-0 text-slate-500" aria-hidden />
                  <span className="sr-only">공고 검색</span>
                  <input
                    value={f.q}
                    onChange={(e) => search(e.target.value)}
                    placeholder="동네 일자리 검색"
                    className="h-full min-w-0 flex-1 bg-transparent text-body-1 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none"
                  />
                </label>
                {f.q && (
                  <button type="button" aria-label="검색어 지우기" onClick={() => search("")} className="flex size-11 shrink-0 items-center justify-center text-slate-600">
                    <X className="size-5" aria-hidden />
                  </button>
                )}
              </div>
              <div className="scrollbar-hidden pointer-events-auto flex gap-2 overflow-x-auto px-4 pt-2.5 pb-3">
                {quick.map((q) => {
                  const mark = quickIcon[q.id];
                  const Icon = q.on ? Check : mark?.Icon;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      aria-pressed={q.on}
                      onClick={q.toggle}
                      className={cn("flex h-11 shrink-0 items-center gap-1.5 rounded-full pr-4 pl-3.5 text-body-2 whitespace-nowrap shadow-md", q.on ? "bg-slate-800 font-semibold text-white" : "bg-white font-medium text-slate-800")}
                    >
                      {Icon && <Icon className={cn("size-4 shrink-0", !q.on && mark?.color)} strokeWidth={q.on ? 2.6 : 2.2} aria-hidden />}
                      {q.label}
                    </button>
                  );
                })}
              </div>
            </>
          }
          sheetTop={
            <ul aria-label="직종" className="grid grid-cols-4 gap-y-3 px-3 pt-1 pb-4">
              {CATEGORIES.map((c) => {
                const on = c.id === f.c;
                return (
                  <li key={c.id}>
                    <button type="button" aria-pressed={on} onClick={() => pick({ c: c.id === "all" ? null : c.id })} className="flex w-full flex-col items-center gap-1.5 py-1">
                      <span className={cn("flex size-13 items-center justify-center rounded-2xl", on ? "bg-baro-blue-50 ring-2 ring-baro-blue" : "bg-baro-field")}>
                        <CategoryIcon id={c.id} className="size-8" />
                      </span>
                      <span className={cn("text-body-3 whitespace-nowrap", on ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>{c.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          }
          fab={
            <button type="button" onClick={map.toggle} className="flex h-12 items-center gap-1.5 rounded-full bg-slate-800 px-5 text-body-1 font-semibold text-white shadow-lg">
              <ListIcon className="size-5" aria-hidden />
              목록
            </button>
          }
          list={(shown) => (
            <ul className="border-t border-border px-5">
              {shown.map((job, i) => (
                <li key={job.id} className={cn(i > 0 && "border-t border-border")}>
                  <FeedItem job={job} v={v} />
                </li>
              ))}
            </ul>
          )}
          empty={<Empty text="조건에 맞는 공고가 없어요" onReset={reset} />}
        />
        <TabBar v={v} isNew={isNew} current="일자리" />
        {sheetEl}
      </>
    );

  return (
    <div className="mx-auto max-w-xl bg-white">
      <FoldHeader
        top={
          <>
            <h1 className="sr-only">일자리 목록</h1>
            <div className="flex items-center justify-between pr-2 pl-5">
              <button type="button" onClick={() => setSheet("d")} className="flex h-16 items-center gap-1 text-title-2 font-bold tracking-[-0.02em] text-slate-900">
                {f.d === "all" ? `${city} 전체` : f.d}
                <ChevronDown className="size-6 text-slate-700" aria-hidden />
              </button>
              <button type="button" aria-label="공고 검색" aria-expanded={searching} onClick={() => setSearching((x) => !x)} className="flex size-12 items-center justify-center text-slate-800">
                {searching ? <X className="size-6" aria-hidden /> : <Search className="size-6" aria-hidden />}
              </button>
            </div>
            {searching && <SearchField value={f.q} onChange={search} className="mx-5 mb-2" />}
          </>
        }
      >
        <ul aria-label="직종" className="scrollbar-hidden flex gap-1 overflow-x-auto px-3 pt-1 pb-1">
          {CATEGORIES.map((c) => {
            const on = c.id === f.c;
            return (
              <li key={c.id} className="shrink-0">
                <button type="button" aria-pressed={on} onClick={() => pick({ c: c.id === "all" ? null : c.id })} className="flex w-17 flex-col items-center gap-1 py-1">
                  <span className={cn("flex size-11 items-center justify-center rounded-full", on ? "bg-baro-blue-50 ring-2 ring-baro-blue" : "bg-baro-field")}>
                    <CategoryIcon id={c.id} className="size-6" />
                  </span>
                  <span className={cn("text-body-3 whitespace-nowrap", on ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>{c.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="scrollbar-hidden flex gap-1.5 overflow-x-auto border-b border-border px-5 pt-2 pb-3">
          {quick.map((q) => (
            <button
              key={q.id}
              type="button"
              aria-pressed={q.on}
              onClick={q.toggle}
              className={cn("flex h-10 shrink-0 items-center gap-1 rounded-lg px-3 text-body-3 whitespace-nowrap", q.on ? "bg-slate-800 font-semibold text-white" : "bg-baro-field font-medium text-slate-700")}
            >
              {q.on && <Check className="size-4" strokeWidth={2.6} aria-hidden />}
              {q.label}
            </button>
          ))}
        </div>
      </FoldHeader>
      <div className="flex items-center justify-end px-3">
        <span className="sr-only" aria-live="polite">
          공고 {n(rows.length)}건
        </span>
        <button type="button" onClick={() => setSheet("s")} className="flex h-11 items-center gap-0.5 px-2 text-body-3 font-medium text-slate-600">
          {SORTS.find((o) => o.id === s)?.label}
          <ChevronDown className="size-4" aria-hidden />
        </button>
      </div>
      {rows.length === 0 ? (
        <Empty text="조건에 맞는 공고가 없어요" onReset={reset} />
      ) : (
        <ul key={`${s}-${JSON.stringify(f)}`} className="zz-swap px-5 pb-24">
          {rows.slice(0, limit).map((job, i) => (
            <li key={job.id} className={cn(i > 0 && "border-t border-border")}>
              <FeedItem job={job} v={v} />
            </li>
          ))}
        </ul>
      )}
      {rows.length > limit && <AutoMore onMore={more} />}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl justify-end px-5">
        <button type="button" onClick={map.toggle} className="pointer-events-auto flex h-13 items-center gap-1.5 rounded-full bg-slate-800 px-5 text-body-1 font-semibold text-white shadow-lg">
          <MapIcon className="size-5" aria-hidden />
          지도
        </button>
      </div>
      <TabBar v={v} isNew={isNew} current="일자리" />
      {sheetEl}
    </div>
  );
}

/** 확정안(12/4): 공고 목록은 B, 지도는 C(ListB 안에서 지도로 바꾸면 ListC 지도를 띄운다). */
export function ListFinal(props: ListProps) {
  return <ListB {...props} v="final" />;
}
