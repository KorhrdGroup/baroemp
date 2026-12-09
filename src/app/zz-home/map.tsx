"use client";

import { type ReactNode, type RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Briefcase, CookingPot, HandHeart, Home, LocateFixed, type LucideIcon, Map as MapIcon, Minus, Monitor, Plus, ShieldCheck, SprayCan, Stethoscope, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { HOME, nearFirst, type Row } from "./data";
import { isGuest } from "./guest";
import { CategoryIcon } from "./parts";

/*
  시안 전용 공고 지도. 지도 라이브러리 없이 오픈스트리트맵 바둑판 그림을 깔고, 그 위에 공고 핀을 꽂는다.
  당근 동네지도 · 지도 앱을 따라: 화면 가득 지도, 위에 떠 있는 검색 · 거르기, 아래에서 끌어 올리는 판(지금 지도에 보이는 공고),
  핀 모양은 시안마다 다른 지도 앱을 따른다(look): A = 네이버 지도(색 네모 + 아래 글자), B = 카카오맵(작은 색 동그라미 + 오른쪽 색 글자),
  C = 당근 지도(흰 동그라미 + 위 급여 말풍선). 오른쪽 아래 "우리 집으로" · 크게/작게 단추.
  좌표는 data.ts 의 임시 자리(fakeSpot)다. 실제 앱은 카카오 · 네이버 지도 같은 것으로 바꾼다.
*/
const TILE = 256;
const MIN_Z = 11;
const MAX_Z = 17;
export type Look = "a" | "b" | "c";
/**
 * 핀 하나가 차지하는 칸(화면 px). 이 안에 든 핀은 하나로 묶는다. named = 회사 이름까지 붙는 배율의 세로.
 * A 는 글자가 아래로, B 는 글자가 오른쪽으로 길고, C 는 위(말풍선) · 아래(이름)로 붙는다.
 */
const CELLS: Record<Look, { w: number; h: number; named: number }> = {
  a: { w: 116, h: 64, named: 84 },
  b: { w: 150, h: 44, named: 62 },
  c: { w: 124, h: 72, named: 96 },
};
/** 이 배율부터 핀에 회사 이름을 적는다(더 멀리서는 이름이 겹쳐 지저분하다). */
const NAME_Z = 15;
/** 지도 위 글자 둘레의 흰 테두리(당근 지도의 장소 이름처럼 바탕 없이 읽히게). */
const HALO = "[text-shadow:0_0_2px_#fff,0_0_2px_#fff,0_0_3px_#fff,0_0_4px_#fff]";
const PAD = 24;

/** 위도 · 경도 → 0~1 메르카토르 좌표. */
const mx = (lng: number) => (lng + 180) / 360;
const my = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

type View = { x: number; y: number; z: number };
type Pt = { row: Row; x: number; y: number };
/** 지금 지도에 보이는 범위(0~1 좌표). */
export type Area = { x0: number; x1: number; y0: number; y1: number };
export type MapApi = { zoom: (dz: number) => void; home: () => void; fit: () => void };

/** 보이는 공고가 모두 들어오는 가장 큰 배율. 위 · 아래에 가린 띠(inset)가 있으면 그 사이에 맞춘다. */
function fit(pts: Pt[], w: number, h: number, inset = { top: 0, bottom: 0 }): View {
  const vis = Math.max(h - inset.top - inset.bottom, 160);
  const dy = (inset.bottom - inset.top) / 2; // 보이는 띠의 가운데가 화면 가운데에서 위로 얼마나
  if (!pts.length) return { x: mx(HOME.lng), y: my(HOME.lat) + dy / (TILE * 2 ** 14), z: 14 };
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let z = MAX_Z - 1;
  while (z > MIN_Z && ((x1 - x0) * TILE * 2 ** z > w - PAD * 2 || (y1 - y0) * TILE * 2 ** z > vis - PAD * 2)) z--;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 + dy / (TILE * 2 ** z), z };
}

/** 핀 말풍선에 적는 급여 [종류, 금액]: ["월급", "216만원"], ["시급", "10,320원"]. 숫자가 없으면 null(말풍선 없이 핀만). */
function pinPay(r: Row): [string, string] | null {
  const m = r.salary.match(/(\d[\d,.]*)\s*(만)?/);
  if (!m) return null;
  if (m[2]) return [r.salaryType, `${m[1]}만원`];
  const v = Number(m[1].replace(/,/g, ""));
  if (/^[시일]/.test(r.salaryType) || v < 10000) return [r.salaryType, `${v.toLocaleString("ko-KR")}원`];
  return [r.salaryType, `${Math.round(v / 10000).toLocaleString("ko-KR")}만원`];
}

/** A · B 핀의 직종 색과 흰 그림(네이버 · 카카오 지도의 업종 아이콘처럼). 파랑은 고른 핀에만 쓴다. */
// text: B 지도의 급여 글자용. 같은 계열을 진하게 해 흰 바탕 대비 5 이상(밝은 색 그대로는 2.7~3.9 로 흐려서, 12/3).
const TONE: Record<string, { color: string; text: string; Icon: LucideIcon }> = {
  care_worker: { color: "#EC5A7B", text: "#C8325A", Icon: HandHeart },
  cook: { color: "#F07F1A", text: "#B25400", Icon: CookingPot },
  facility_cleaning: { color: "#109C94", text: "#0B7A73", Icon: SprayCan },
  security: { color: "#5B6B8A", text: "#5B6B8A", Icon: ShieldCheck },
  logistics_driver: { color: "#B5760F", text: "#9A6309", Icon: Truck },
  nurse_assistant: { color: "#2D9A5F", text: "#1F7A49", Icon: Stethoscope },
  office_admin: { color: "#8758EC", text: "#7045D6", Icon: Monitor },
  etc: { color: "#78818F", text: "#5F6773", Icon: Briefcase },
};
const tone = (c: string | null) => TONE[c ?? "etc"] ?? TONE.etc;
const SHADOW = "shadow-[0_1px_4px_rgba(0,0,0,0.28)]";

/** 공고 핀 하나. 가운데(동그라미 · 네모)가 공고 자리이고, 글자 · 말풍선은 그 둘레에 붙어 함께 눌린다. */
function Marker({ look, row, on, named }: { look: Look; row: Row; on: boolean; named: boolean }) {
  const pay = pinPay(row);
  const { color, text, Icon } = tone(row.category);
  if (look === "a")
    // 네이버 지도: 둥근 네모(직종 색, 흰 그림) 아래에 굵은 글자 두 줄(급여 / 회사). 고르면 파란 네모로 커진다.
    return (
      <>
        <span className={cn("flex size-8 items-center justify-center rounded-[10px] border-2 border-white text-white transition-transform duration-150", SHADOW, on && "scale-125 bg-baro-blue")} style={on ? undefined : { backgroundColor: color }}>
          <Icon className="size-4.5" strokeWidth={2.4} aria-hidden />
        </span>
        <span className={cn("absolute top-full left-1/2 mt-1 flex -translate-x-1/2 flex-col items-center text-body-3 leading-tight whitespace-nowrap", HALO)}>
          <span className={cn("font-semibold", on ? "text-baro-blue" : "text-slate-900")}>{pay ? pay.join(" ") : row.company}</span>
          {pay && named && <span className="max-w-32 truncate font-medium text-slate-700">{row.company}</span>}
        </span>
      </>
    );
  if (look === "b")
    // 카카오맵: 작은 색 동그라미(흰 테두리) 오른쪽에 직종 색 글자(급여 / 회사, 글자는 진한 색). 고르면 파랗게.
    return (
      <>
        <span className={cn("flex size-7 items-center justify-center rounded-full border-2 border-white text-white transition-transform duration-150", SHADOW, on && "scale-125 bg-baro-blue")} style={on ? undefined : { backgroundColor: color }}>
          <Icon className="size-4" strokeWidth={2.4} aria-hidden />
        </span>
        <span className={cn("absolute top-1/2 left-full ml-1.5 flex -translate-y-1/2 flex-col text-left text-body-3 leading-tight whitespace-nowrap", HALO)}>
          <span className="font-semibold" style={{ color: on ? "var(--color-baro-blue)" : text }}>
            {pay ? pay.join(" ") : row.company}
          </span>
          {pay && named && <span className="max-w-32 truncate font-medium text-slate-600">{row.company}</span>}
        </span>
      </>
    );
  // 당근 지도: 흰 동그라미에 직종 그림, 위에 "포장주문 3,000원 할인" 같은 흰 알약 말풍선(급여 종류는 옅게, 금액은 굵게), 아래에 회사 이름.
  return (
    <>
      {pay && (
        <span className={cn("absolute bottom-full left-1/2 mb-1 flex h-8 -translate-x-1/2 items-center gap-1 rounded-full px-3 text-body-3 whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.18)]", on ? "bg-baro-blue text-white" : "bg-white text-slate-900")}>
          <span className={cn("font-medium", on ? "text-white/85" : "text-slate-600")}>{pay[0]}</span>
          <span className="font-semibold">{pay[1]}</span>
        </span>
      )}
      <PinDot category={row.category} on={on} />
      {(on || named) && <span className={cn("absolute top-full left-1/2 mt-0.5 max-w-32 -translate-x-1/2 truncate px-1 text-body-3 font-semibold whitespace-nowrap text-slate-900", HALO)}>{row.company}</span>}
    </>
  );
}

/**
 * 가까운 핀 묶음 "○건": 지도가 탁해 보이지 않게 셋 다 흰 바탕(12/2). A 는 진한 테두리 둥근 네모, B 는 옅은 둘레 동그라미, C 는 그냥 흰 동그라미. 고르면 파랗게.
 * C(확정안 지도)는 숫자만 있으면 밋밋해 앞에 작은 가방 · 옅은 파란 테두리를 둔다(12/9). 멀리서도 공고 묶음인 게 보이게
 */
function Cluster({ look, count, on }: { look: Look; count: number; on: boolean }) {
  return (
    <span
      className={cn(
        "flex h-9 min-w-9 items-center justify-center px-2.5 text-body-3 font-semibold",
        SHADOW,
        look === "a" ? "rounded-xl border-2" : look === "b" ? "rounded-full ring-4" : "gap-1 rounded-full pl-2 ring-2",
        on ? "border-baro-blue bg-baro-blue text-white ring-baro-blue/20" : cn("bg-white text-slate-900", look === "a" && "border-slate-700", look === "b" && "ring-slate-900/10", look === "c" && "ring-baro-blue/35"),
      )}
    >
      {look === "c" && <Briefcase className={cn("size-4 shrink-0", on ? "text-white" : "text-baro-blue")} strokeWidth={2.4} aria-hidden />}
      {count}건
    </span>
  );
}

/**
 * 우리 집 자리: 까만 동그라미(A 는 네이버처럼 둥근 네모) + 아래에 흰 테두리 글자(당근 "내 장소", 카카오 "회사"처럼).
 * 묶음 · 공고 핀(z-10 · z-20)보다 아래: 집 근처에 공고가 몰려 묶음이 겹치기 쉬운데, 그때 숫자가 가려지지 않게.
 * 멀리 볼 때(13배율 이하, "우리 집으로"는 14)는 "우리 집" 글자를 빼서 옆 묶음 숫자를 가리지 않게. 누르는 건 아래 핀으로 통하게.
 */
function HomeMark({ look = "c", small, label = true, style }: { look?: Look; small?: boolean; label?: boolean; style: React.CSSProperties }) {
  return (
    <span aria-hidden className={cn("pointer-events-none absolute z-5 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center border-2 border-white bg-slate-900 text-white", SHADOW, look === "a" ? "rounded-[10px]" : "rounded-full", small ? "size-8" : "size-9")} style={style}>
      <Home className={small ? "size-4" : "size-5"} aria-hidden />
      {label && <span className={cn("absolute top-full left-1/2 mt-0.5 -translate-x-1/2 text-body-3 font-semibold whitespace-nowrap text-slate-900", HALO)}>우리 집</span>}
    </span>
  );
}

/** 공고 핀의 동그라미: 흰 바탕에 직종 그림. 고르면 파란 테두리로 조금 커진다. */
function PinDot({ category, on }: { category: string | null; on?: boolean }) {
  return (
    <span className={cn("flex size-9 items-center justify-center rounded-full bg-white transition-transform duration-150", SHADOW, on && "scale-110 ring-[3px] ring-baro-blue")}>
      <CategoryIcon id={category} className="size-5.5" />
    </span>
  );
}

export function JobMap({
  rows,
  selected,
  onSelect,
  onArea,
  api,
  focusY = 0.5,
  inset,
  showHome,
  look = "c",
  className,
}: {
  rows: Row[];
  /** 지금 고른 공고 id 들(핀 하나 또는 같은 자리에 겹친 여러 건) */
  selected: string[] | null;
  onSelect: (ids: string[] | null) => void;
  /** 지도를 옮기거나 크기를 바꾸고 잠시 멈추면 보이는 범위를 알린다 */
  onArea?: (a: Area) => void;
  /** 바깥 단추(크게 · 작게 · 우리 집으로)가 부르는 손잡이 */
  api?: RefObject<MapApi | null>;
  /** 핀을 고르면 그 핀을 화면 높이의 이 비율 자리로 옮긴다(아래 판에 가리지 않게) */
  focusY?: number;
  /** 처음 맞출 때 위 · 아래에 가린 띠(px) */
  inset?: { top: number; bottom: number };
  /** 회원이면 집 자리를 보인다 */
  showHome: boolean;
  /** 핀 모양: a 네이버 · b 카카오 · c 당근 */
  look?: Look;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [pinch, setPinch] = useState<{ scale: number; ox: number; oy: number } | null>(null);
  const pts = useMemo<Pt[]>(() => rows.map((row) => ({ row, x: mx(row.lng), y: my(row.lat) })), [rows]);

  // 조건이 바뀌면(보이는 공고가 달라지면) 다시 모두 들어오게 맞춘다.
  const key = `${rows.length}:${rows[0]?.id}:${rows.at(-1)?.id}`;
  const [prevKey, setPrevKey] = useState(key);
  if (key !== prevKey) {
    setPrevKey(key);
    setView(null);
  }

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cur = size ? (view ?? fit(pts, size.w, size.h, inset)) : null;
  const shift = (z: number) => (size ? ((0.5 - focusY) * size.h) / (TILE * 2 ** z) : 0);

  /** 화면의 (sx, sy) 자리를 그대로 두고 배율을 dz 만큼 바꾼다. */
  const zoomAt = (dz: number, sx?: number, sy?: number) => {
    if (!cur || !size) return;
    const z = clampZ(cur.z + dz);
    if (z === cur.z) return;
    const W = TILE * 2 ** cur.z;
    const ax = cur.x + ((sx ?? size.w / 2) - size.w / 2) / W;
    const ay = cur.y + ((sy ?? size.h / 2) - size.h / 2) / W;
    const k = 2 ** (cur.z - z);
    setView({ x: ax + (cur.x - ax) * k, y: ay + (cur.y - ay) * k, z });
  };

  useImperativeHandle(api, () => ({
    zoom: (dz) => zoomAt(dz),
    home: () => setView({ x: mx(HOME.lng), y: my(HOME.lat) + shift(14), z: 14 }),
    fit: () => setView(null),
  }));

  // 지도가 멈추면 보이는 범위를 알린다(끄는 동안 매번 알리지 않게 조금 기다린다).
  const onAreaRef = useRef(onArea);
  useEffect(() => {
    onAreaRef.current = onArea;
  });
  const [cx, cy, cz, sw, sh] = [cur?.x, cur?.y, cur?.z, size?.w, size?.h];
  useEffect(() => {
    if (cx === undefined || cy === undefined || cz === undefined || !sw || !sh) return;
    const W = TILE * 2 ** cz;
    const t = setTimeout(() => onAreaRef.current?.({ x0: cx - sw / 2 / W, x1: cx + sw / 2 / W, y0: cy - sh / 2 / W, y1: cy + sh / 2 / W }), 150);
    return () => clearTimeout(t);
  }, [cx, cy, cz, sw, sh]);

  // 마우스 휠(넓은 화면 확인용). 화면이 같이 내려가지 않게 passive 가 아닌 리스너로 단다.
  const zoomAtRef = useRef(zoomAt);
  useEffect(() => {
    zoomAtRef.current = zoomAt;
  });
  const wheelAt = useRef(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = (e: WheelEvent) => {
      e.preventDefault();
      if (Date.now() - wheelAt.current < 250) return;
      wheelAt.current = Date.now();
      const r = el.getBoundingClientRect();
      zoomAtRef.current(e.deltaY < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  // 끌기 · 두 손가락. 핀을 누를 수 있게, 조금 움직인 뒤에야 포인터를 붙잡는다.
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef({ moved: 0, startDist: 0 });
  const local = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    ptrs.current.set(e.pointerId, local(e));
    if (ptrs.current.size === 1) drag.current = { moved: 0, startDist: 0 };
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      drag.current.startDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev || !cur) return;
    const p = local(e);
    ptrs.current.set(e.pointerId, p);
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.current.moved > 6 && !box.current!.hasPointerCapture(e.pointerId)) box.current!.setPointerCapture(e.pointerId);
    if (ptrs.current.size === 1) {
      if (drag.current.moved <= 6) return;
      const W = TILE * 2 ** cur.z;
      setView({ ...cur, x: cur.x - dx / W, y: cur.y - dy / W });
    } else if (ptrs.current.size === 2 && drag.current.startDist) {
      const [a, b] = [...ptrs.current.values()];
      setPinch({ scale: Math.hypot(a.x - b.x, a.y - b.y) / drag.current.startDist, ox: (a.x + b.x) / 2, oy: (a.y + b.y) / 2 });
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (pinch && ptrs.current.size < 2) {
      zoomAt(Math.round(Math.log2(pinch.scale)), pinch.ox, pinch.oy);
      setPinch(null);
    }
  };

  const groups = useMemo(() => {
    if (!cur) return [];
    const W = TILE * 2 ** cur.z;
    const cell = CELLS[look];
    const cellH = cur.z >= NAME_Z ? cell.named : cell.h;
    // 바둑판 칸으로 나누면 칸 경계 양쪽 핀이 겹쳐 보여서, 먼저 놓인 핀에서 가로 cell.w · 세로 cellH 안이면 그 묶음에 넣는다.
    const cells: { ax: number; ay: number; pts: Pt[] }[] = [];
    for (const p of pts) {
      const [px, py] = [p.x * W, p.y * W];
      const hit = cells.find((c) => Math.abs(c.ax - px) < cell.w && Math.abs(c.ay - py) < cellH);
      if (hit) hit.pts.push(p);
      else cells.push({ ax: px, ay: py, pts: [p] });
    }
    return cells.map(({ pts: g }) => ({
      ids: g.map((p) => p.row.id),
      first: g[0].row,
      x: g.reduce((s, p) => s + p.x, 0) / g.length,
      y: g.reduce((s, p) => s + p.y, 0) / g.length,
    }));
  }, [pts, cur, look]);

  const picked = new Set(selected ?? []);
  // 지금 화면 왼쪽 위가 세계 그림의 어디인지(px). 이걸로 바둑판 그림과 핀 자리를 낸다.
  const frame = cur && size ? { W: TILE * 2 ** cur.z, left: cur.x * TILE * 2 ** cur.z - size.w / 2, top: cur.y * TILE * 2 ** cur.z - size.h / 2 } : null;
  const toScreen = (x: number, y: number) => (frame ? { left: x * frame.W - frame.left, top: y * frame.W - frame.top } : { left: 0, top: 0 });
  const tiles: { k: string; url: string; left: number; top: number }[] = [];
  if (cur && size && frame) {
    const n = 2 ** cur.z;
    for (let ty = Math.floor(frame.top / TILE); ty <= Math.floor((frame.top + size.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(frame.left / TILE); tx <= Math.floor((frame.left + size.w) / TILE); tx++) {
        tiles.push({ k: `${cur.z}/${tx}/${ty}`, url: `https://tile.openstreetmap.org/${cur.z}/${((tx % n) + n) % n}/${ty}.png`, left: tx * TILE - frame.left, top: ty * TILE - frame.top });
      }
    }
  }
  const home = toScreen(mx(HOME.lng), my(HOME.lat));

  return (
    <div
      ref={box}
      role="region"
      aria-label={`공고 지도, ${rows.length}건`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={() => drag.current.moved <= 6 && onSelect(null)}
      className={cn("relative isolate touch-none overflow-hidden bg-[#EEF0F2] select-none", className)}
    >
      <div className="absolute inset-0" style={pinch ? { transform: `scale(${pinch.scale})`, transformOrigin: `${pinch.ox}px ${pinch.oy}px` } : undefined}>
        <div aria-hidden className="absolute inset-0 [filter:saturate(0.35)_brightness(1.03)]">
          {tiles.map((t) => (
            <div key={t.k} className="absolute size-64 bg-cover" style={{ left: t.left, top: t.top, backgroundImage: `url(${t.url})` }} />
          ))}
        </div>
        {cur && showHome && <HomeMark look={look} label={cur.z >= 14} style={home} />}
        {cur &&
          groups.map((g) => {
            const pos = toScreen(g.x, g.y);
            const on = g.ids.some((id) => picked.has(id));
            const many = g.ids.length > 1;
            return (
              <button
                key={g.ids[0]}
                type="button"
                aria-pressed={on}
                aria-label={many ? `공고 ${g.ids.length}건, 눌러서 크게 보기` : `${g.first.title}, ${g.first.salaryType} ${g.first.salary}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (drag.current.moved > 6) return;
                  if (many && cur.z < MAX_Z) return zoomAt(2, pos.left, pos.top);
                  if (size) setView({ ...cur, x: g.x, y: g.y + shift(cur.z) });
                  onSelect(g.ids);
                }}
                className={cn("absolute flex -translate-x-1/2 -translate-y-1/2", on ? "z-30" : many ? "z-10" : "z-20")}
                style={pos}
              >
                {many ? <Cluster look={look} count={g.ids.length} on={on} /> : <Marker look={look} row={g.first} on={on} named={cur.z >= NAME_Z} />}
              </button>
            );
          })}
      </div>
    </div>
  );
}

const PAGE = 15;

/**
 * 화면 가득 지도 + 아래에서 끌어 올리는 판(당근 동네지도 · 지도 앱 모양).
 * 위에 뜨는 것(top) · 판 맨 위(sheetTop) · 판 위에 붙어 뜨는 단추(fab) · 공고 줄(list) 은 시안마다 다르게 넘긴다.
 * 판에는 지금 지도에 보이는(판 · 위 막대에 가리지 않은) 공고만 가까운 순으로. 핀을 고르면 그 공고만.
 */
export function MapScreen({
  rows,
  showHome,
  top,
  sheetTop,
  fab,
  areaLabel,
  list,
  empty,
  sheetClassName,
  look,
}: {
  rows: Row[];
  showHome: boolean;
  /** 핀 모양: a 네이버 · b 카카오 · c 당근 */
  look: Look;
  top: ReactNode;
  sheetTop?: ReactNode;
  fab?: ReactNode;
  /** "지도 안 공고" 처럼 판 제목 앞말 */
  areaLabel: string;
  list: (rows: Row[]) => ReactNode;
  empty: ReactNode;
  sheetClassName?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const [H, setH] = useState(0);
  const [topH, setTopH] = useState(0);
  const [snap, setSnap] = useState<"peek" | "half" | "full">("half");
  const [dragH, setDragH] = useState<number | null>(null);
  const [sel, setSel] = useState<string[] | null>(null);
  const [area, setArea] = useState<Area | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const api = useRef<MapApi>(null);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      setH(root.current?.clientHeight ?? 0);
      setTopH(topRef.current?.offsetHeight ?? 0);
    });
    if (root.current) ro.observe(root.current);
    if (topRef.current) ro.observe(topRef.current);
    // 지도 화면이 떠 있는 동안 뒤 목록이 굴러가지 않게
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      ro.disconnect();
      html.style.overflow = prev;
    };
  }, []);

  // 확정안(C, 12/9): 끝까지 올리면 판이 위 막대 바로 밑까지 꽉 차 지도를 다 가린다(목록 보기). 위 막대 뒤는 흰 바탕, 아래에 "지도" 단추.
  // A · B 비교 시안은 그대로(위 막대 밑 8px 띄우고 지도가 살짝 비친다)
  const fills = look === "c";
  const snaps = { peek: 136, half: Math.round(H * 0.46), full: Math.max(fills ? H - topH : H - topH - 8, 240) };
  const sheetH = dragH ?? snaps[snap];
  const filled = fills && snap === "full" && dragH === null;
  // 핀을 고르면 위 막대와 판 사이 가운데로 옮긴다. 판 위에 뜨는 단추(fab, C "목록": 높이 48 + 아래 12)가 있으면 그 위까지만(12/3, 집 옆 핀이 단추에 가려서).
  const fabH = fab ? 60 : 0;
  const focusY = H ? (topH + (H - sheetH - fabH)) / 2 / H : 0.5;

  // 판이 가린 만큼은 빼고 세되, 판을 반보다 높이 올려도 반일 때 보이던 자리로 센다(12/3).
  // 그러지 않으면 판을 끝까지 올렸을 때 보이는 지도가 거의 없어 "공고가 없어요"가 떴다. 판을 올리는 건 목록을 더 보려는 것이므로 목록은 그대로 둔다.
  const coverH = Math.min(sheetH, snaps.half);
  const inArea = useMemo(() => {
    if (!area || !H) return nearFirst(rows);
    // 위 막대와 아래 판에 가린 곳은 빼고 센다.
    const span = area.y1 - area.y0;
    const y0 = area.y0 + (span * topH) / H;
    const y1 = area.y0 + (span * (H - coverH)) / H;
    return nearFirst(
      rows.filter((r) => {
        const x = mx(r.lng);
        const y = my(r.lat);
        return x >= area.x0 && x <= area.x1 && y >= y0 && y <= y1;
      }),
    );
  }, [rows, area, H, topH, coverH]);
  const picks = sel ? rows.filter((r) => sel.includes(r.id)) : [];
  const shown = picks.length ? picks : inArea.slice(0, limit);

  // 판 손잡이 끌기. 누른 뒤의 움직임은 창 전체에서 받는다(마우스가 손잡이 밖으로 나가도 이어지게, 손잡이 줄의 단추도 눌리게).
  const dragged = useRef(false);
  const nearest = (h: number) => (["peek", "half", "full"] as const).reduce((a, b) => (Math.abs(snaps[b] - h) < Math.abs(snaps[a] - h) ? b : a));
  const onDown = (e: React.PointerEvent) => {
    const start = { y: e.clientY, h: sheetH };
    let moved = 0;
    let last = sheetH;
    dragged.current = false;
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - start.y;
      moved = Math.max(moved, Math.abs(dy));
      if (moved <= 5) return;
      last = Math.min(snaps.full, Math.max(snaps.peek, start.h - dy));
      setDragH(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (moved > 5) {
        dragged.current = true;
        setSnap(nearest(last));
      }
      setDragH(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const tapHandle = () => {
    if (dragged.current) return void (dragged.current = false);
    setSnap(snap === "peek" ? "half" : snap === "half" ? "full" : "peek");
  };

  const title = picks.length ? `고른 자리 공고 ${picks.length}건` : `${areaLabel} ${inArea.length.toLocaleString("ko-KR")}건`;
  const roundBtn = "pointer-events-auto flex size-12 items-center justify-center bg-white text-slate-800 shadow-md";

  return (
    <div ref={root} className="fixed inset-x-0 top-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[35] mx-auto max-w-xl overflow-hidden bg-[#EEF0F2]">
      <JobMap
        api={api}
        rows={rows}
        selected={sel}
        onSelect={(ids) => {
          setSel(ids);
          setLimit(PAGE);
          if (ids && snap !== "half") setSnap("half");
        }}
        onArea={setArea}
        focusY={focusY}
        inset={{ top: topH, bottom: snaps.half + fabH }}
        showHome={showHome}
        look={look}
        className="absolute inset-0"
      />
      {fills && <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 z-10 bg-white transition-opacity duration-200", filled ? "opacity-100" : "opacity-0")} style={{ height: topH }} />}
      <div ref={topRef} className="pointer-events-none absolute inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)]">
        {top}
      </div>
      <section
        aria-label="지도 안 공고"
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 flex flex-col bg-white",
          filled ? "rounded-none" : "rounded-t-[20px] shadow-[0_-6px_20px_rgba(0,0,0,0.12)]",
          dragH === null && "transition-[height,border-radius] duration-200",
          sheetClassName,
        )}
        style={{ height: sheetH }}
      >
        {/* 판 위에 붙어 뜨는 줄: 지도 출처 · 시안 단추 · 크게/작게 · 우리 집으로 */}
        <div className={cn("pointer-events-none absolute inset-x-0 bottom-full grid grid-cols-[1fr_auto_1fr] items-end gap-2 px-4 pb-3", snap === "full" && dragH === null && "hidden")}>
          <p className="self-end justify-self-start rounded bg-white/80 px-1 text-[11px] leading-4 text-slate-600">© OpenStreetMap</p>
          <div className="pointer-events-auto">{fab}</div>
          <div className="flex flex-col items-end gap-2 justify-self-end">
            <div className="flex flex-col overflow-hidden rounded-xl shadow-md">
              <button type="button" aria-label="지도 크게" onClick={() => api.current?.zoom(1)} className={cn(roundBtn, "shadow-none")}>
                <Plus className="size-5" aria-hidden />
              </button>
              <span aria-hidden className="h-px bg-slate-200" />
              <button type="button" aria-label="지도 작게" onClick={() => api.current?.zoom(-1)} className={cn(roundBtn, "shadow-none")}>
                <Minus className="size-5" aria-hidden />
              </button>
            </div>
            <button type="button" aria-label={showHome ? "우리 집으로" : "공고 모두 보이게"} onClick={() => (showHome ? api.current?.home() : api.current?.fit())} className={cn(roundBtn, "rounded-full")}>
              <LocateFixed className="size-6" aria-hidden />
            </button>
          </div>
        </div>
        <div onPointerDown={onDown} className="shrink-0 cursor-grab touch-none">
          <button type="button" aria-label={snap === "full" ? "목록 판 내리기" : "목록 판 올리기"} onClick={tapHandle} className="flex h-6 w-full items-end justify-center">
            <span aria-hidden className={cn("h-1.5 w-10 rounded-full bg-slate-300", filled && "invisible")} />
          </button>
          <div className="flex min-h-12 items-center justify-between gap-3 px-5">
            <h2 className="text-body-1 font-semibold text-slate-900" aria-live="polite">
              {title}
            </h2>
            {picks.length > 0 && (
              <button type="button" onClick={() => setSel(null)} className="h-11 shrink-0 text-body-2 font-medium text-slate-600">
                모두 보기
              </button>
            )}
          </div>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", filled ? "pb-24" : "pb-4")}>
          {!picks.length && sheetTop}
          {rows.length === 0 ? (
            empty
          ) : shown.length ? (
            list(shown)
          ) : (
            <p className="px-5 py-8 text-center text-body-2 font-medium break-keep text-slate-600">이 자리에는 공고가 없어요. 지도를 옮기거나 작게 해 보세요.</p>
          )}
          {!picks.length && inArea.length > limit && (
            <div className="px-5">
              <button type="button" onClick={() => setLimit((x) => x + PAGE)} className="mt-2 h-14 w-full rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800">
                공고 더 보기
              </button>
            </div>
          )}
        </div>
        {filled && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
            <button type="button" onClick={() => setSnap("half")} className="pointer-events-auto flex h-12 items-center gap-1.5 rounded-full bg-slate-800 px-5 text-body-1 font-semibold text-white shadow-lg">
              <MapIcon className="size-5" aria-hidden />
              지도
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * 움직이지 않는 작은 지도(C 상세의 "일하는 곳"). 일하는 곳을 가운데 핀으로, 가까우면 우리 집도 함께.
 * 너비를 재지 않도록 바둑판을 가운데(50%) 기준으로 깐다. 화면을 굴릴 때 걸리지 않게 손을 대도 움직이지 않는다.
 */
/** pin = 가운데 공고 핀(상세). 내 동네 범위 판은 핀 없이 집을 가운데 두고 children 으로 범위 원을 얹는다. */
export function StaticMap({ lat, lng, showHome, z = 15, pin = true, category = null, className, children }: { lat: number; lng: number; showHome: boolean; z?: number; pin?: boolean; category?: string | null; className?: string; children?: ReactNode }) {
  const W = TILE * 2 ** z;
  const cx = mx(lng) * W;
  const cy = my(lat) * W;
  const tx0 = Math.floor(cx / TILE);
  const ty0 = Math.floor(cy / TILE);
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -2; dx <= 2; dx++) tiles.push({ k: `${dx},${dy}`, url: `https://tile.openstreetmap.org/${z}/${tx0 + dx}/${ty0 + dy}.png`, left: (tx0 + dx) * TILE - cx, top: (ty0 + dy) * TILE - cy });
  const hx = mx(HOME.lng) * W - cx;
  const hy = my(HOME.lat) * W - cy;
  const homeIn = showHome && Math.abs(hx) < 150 && hy > -64 && hy < 30; // 아래 "우리 집" 글자까지 안 잘리게
  const at = (x: number, y: number) => ({ left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)` });
  return (
    <div aria-hidden className={cn("relative isolate overflow-hidden bg-[#EEF0F2]", className)}>
      <div className="absolute inset-0 [filter:saturate(0.35)_brightness(1.03)]">
        {tiles.map((t) => (
          <div key={t.k} className="absolute size-64 bg-cover" style={{ ...at(t.left, t.top), backgroundImage: `url(${t.url})` }} />
        ))}
      </div>
      {children}
      {homeIn && <HomeMark small style={at(hx, hy)} />}
      {pin && (
        <span className="absolute z-20 -translate-x-1/2 -translate-y-1/2" style={at(0, 0)}>
          <PinDot category={category} on />
        </span>
      )}
      <p className="absolute right-1 bottom-0.5 z-30 rounded bg-white/80 px-1 text-[11px] leading-4 text-slate-600">© OpenStreetMap</p>
    </div>
  );
}

const noSubscribe = () => () => {};
/** 확정안 공고 상세의 근무 위치 지도(12/7). 로그인 전(손님)은 집을 모르니 우리 집 표시 없이 일하는 곳만. */
export function WorkMap({ lat, lng, category, className }: { lat: number; lng: number; category?: string | null; className?: string }) {
  const guest = useSyncExternalStore(noSubscribe, isGuest, () => false);
  return <StaticMap lat={lat} lng={lng} showHome={!guest} category={category} className={className} />;
}
