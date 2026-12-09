/*
  앱 일자리 지도(확정안 lists.tsx ListC 지도 + map.tsx MapScreen look="c", 12/9 9차)의 순수 계산. 화면(app-job-map.tsx) · 앱 지도 공고 GET(api/jobs/map/app/route.ts)이 같이 쓴다.
  테스트: app-job-map-view.test.ts (node --import tsx --test)

  주소: 앱 일자리 목록과 같은 이름(keyword · region · sgg · category · work · beginner · closingSoon · direct · pay · payMin · sort)을 그대로 받아
  목록 ↔ 지도를 오가도 조건이 이어진다(resolveAppJobsFilter · appJobsSearch 를 그대로 쓴다).
  지도에만 있는 것: hours(근무시간 알약 — morning · afternoon · full · short) · public=1(공공 일자리). 목록에는 그 조건이 없어 목록으로 갈 때는 뗀다.
  지도가 스스로 적는 자리: lat · lng · level(공고를 보고 뒤로 와도 그 자리). from=list(목록의 "지도로 보기"로 왔음).

  근무시간 · 공공 일자리는 지도 데이터(DB 함수 job_map_groups · job_map_list)에 거를 값이 없어, 받아 온 공고를 화면에서 거른다:
  근무시간은 공고 원문을 readWorkHours 로 읽은 "09:00~18:00"에서, 공공 일자리는 회사 이름(isPublicEmployer)으로.
*/
import type { Region } from "@/types";
import { isPublicEmployer } from "@/features/app-ui/app-home-rows";
import { addDaysToKey, kstDateKey } from "@/lib/app-shell/kst-days";
import {
  appJobsSearch,
  resolveAppJobsFilter,
  type AppJobsFilter,
  type AppJobsSearchParams,
} from "@/lib/app-shell/app-jobs-view";

export type AppMapHours = "morning" | "afternoon" | "full" | "short";

/** 위 근무시간 알약(확정안 HOURS 의 "모든 시간"을 뺀 넷, 글자는 괄호 앞까지) */
export const APP_MAP_HOURS: { id: AppMapHours; label: string }[] = [
  { id: "morning", label: "오전만" },
  { id: "afternoon", label: "오후만" },
  { id: "full", label: "하루 종일" },
  { id: "short", label: "하루 4시간 이하" },
];

const HOURS_IDS = new Set<string>(APP_MAP_HOURS.map((h) => h.id));

export interface AppMapFilter {
  /** 목록과 같은 조건(주소 이름도 같다) */
  list: AppJobsFilter;
  hours: AppMapHours | "";
  publicOnly: boolean;
}

export type AppMapSearchParams = AppJobsSearchParams & Partial<Record<"hours" | "public", string | string[]>>;

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** 주소 → 지도 조건. defaultRegion = 회원 희망 지역(목록과 같은 기본) */
export function resolveAppMapFilter(sp: AppMapSearchParams, defaultRegion?: Region | null): AppMapFilter {
  const hours = one(sp.hours);
  return {
    list: resolveAppJobsFilter(sp, defaultRegion),
    hours: hours && HOURS_IDS.has(hours) ? (hours as AppMapHours) : "",
    publicOnly: one(sp.public) === "1",
  };
}

/** 지도 조건 → 주소 쿼리(앞 "?" 없이). 목록 조건 다음에 지도만의 hours · public */
export function appMapSearch(f: AppMapFilter, defaultRegion?: Region | null): string {
  const p = new URLSearchParams(appJobsSearch(f.list, defaultRegion));
  if (f.hours) p.set("hours", f.hours);
  if (f.publicOnly) p.set("public", "1");
  return p.toString();
}

/**
 * 지도 주소. view 가 있으면 지도 자리(lat · lng · level)를 붙이고, fromList 면 from=list.
 * 동네를 새로 고를 때는 view 없이 보낸다 — 서버가 그 동네 가운데를 다시 잡는다((site)/jobs/map/page.tsx initialView).
 */
export function appMapHref(
  f: AppMapFilter,
  defaultRegion: Region | null | undefined,
  opts: { view?: { lat: number; lng: number; level: number }; fromList?: boolean } = {},
): string {
  const p = new URLSearchParams(appMapSearch(f, defaultRegion));
  if (opts.fromList) p.set("from", "list");
  if (opts.view) {
    p.set("lat", opts.view.lat.toFixed(5));
    p.set("lng", opts.view.lng.toFixed(5));
    p.set("level", String(opts.view.level));
  }
  const qs = p.toString();
  return `/jobs/map${qs ? `?${qs}` : ""}`;
}

/** 지도 데이터(DB 함수)가 거를 수 있는 조건만: 검색어 · 직종 · 경력 무관 · 마감 임박(웹 지도와 같은 이름) */
export function appMapServerFilter(f: AppJobsFilter): { keyword?: string; category?: string; beginner?: string; closingSoon?: string } {
  return {
    keyword: f.keyword || undefined,
    category: f.category.length ? f.category.join(",") : undefined,
    beginner: f.beginner ? "1" : undefined,
    closingSoon: f.closingSoon ? "1" : undefined,
  };
}

/** 화면에서 거르는 조건(근무시간 · 공공 일자리)이 켜졌는지. 켜지면 지도는 받아 온 공고를 화면에서 묶는다 */
export const needsScreenFilter = (f: Pick<AppMapFilter, "hours" | "publicOnly">) => Boolean(f.hours) || f.publicOnly;

/** 지도에 걸리지 않는 목록 조건(근무 형태 · 사장님 직접 · 급여). 지도는 알리기만 하고, 목록으로 돌아가면 다시 걸린다 */
export function appMapIgnoredLabels(f: AppJobsFilter): string[] {
  return [f.work ? "근무 형태" : "", f.direct ? "사장님 직접 공고" : "", f.pay ? "급여 조건" : ""].filter(Boolean);
}

/**
 * readWorkHours 가 읽은 "09:00~18:00" · "22:00~다음 날 06:00" → 확정안(data.ts readHours)의 거르기 값.
 * 오전만 = 오후 1시 전에 끝남, 오후만 = 낮 12시 넘어 시작, 그 밖(밤을 넘기는 일 포함)은 하루 종일. 4시간 이하는 따로. 못 읽으면 null
 */
export function workBand(hours: string): { band: "morning" | "afternoon" | "full"; short: boolean } | null {
  const m = hours.match(/^(\d{2}):(\d{2})~(다음 날 )?(\d{2}):(\d{2})$/);
  if (!m) return null;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[4]) * 60 + Number(m[5]);
  const overnight = Boolean(m[3]);
  const length = (overnight ? end + 1440 : end) - start;
  return {
    band: overnight ? "full" : end <= 13 * 60 ? "morning" : start >= 12 * 60 ? "afternoon" : "full",
    short: length <= 4 * 60,
  };
}

/** 이 공고가 지도의 화면 거르기(근무시간 · 공공 일자리)를 지나는지. 근무시간을 못 읽은 공고는 시간 알약이 켜지면 빠진다(확정안과 같다) */
export function passesScreenFilter(job: { hours: string; company: string }, f: Pick<AppMapFilter, "hours" | "publicOnly">): boolean {
  if (f.publicOnly && !isPublicEmployer(job.company)) return false;
  if (!f.hours) return true;
  const b = workBand(job.hours);
  if (!b) return false;
  return f.hours === "short" ? b.short : b.band === f.hours;
}

/** 들어온 날 → "오늘" · "어제" · "3일 전"(확정안 ageText, 한국 날짜). 모르면 "" */
export function postedAgeText(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "";
  const today = kstDateKey(now);
  const day = kstDateKey(iso);
  if (day >= today) return "오늘";
  if (day === addDaysToKey(today, -1)) return "어제";
  const days = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return `${days}일 전`;
}

export interface LatLngBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

/**
 * 지도 네모에서 위 막대(top px)와 아래 판(bottom px)에 가린 띠를 뺀 네모(확정안 MapScreen inArea: 판 · 위 막대에 가리지 않은 곳만 센다).
 * 한 화면 안에서는 위도를 화면 높이에 곧게 나눠도 충분하다. 가린 띠가 너무 크면 가운데 1/4 은 남긴다
 */
export function uncoveredBox(b: LatLngBox, heightPx: number, topPx: number, bottomPx: number): LatLngBox {
  if (!(heightPx > 0)) return b;
  const span = b.north - b.south;
  let top = Math.max(0, topPx);
  let bottom = Math.max(0, bottomPx);
  if (top + bottom > heightPx * 0.75) {
    const k = (heightPx * 0.75) / (top + bottom);
    top *= k;
    bottom *= k;
  }
  return { ...b, north: b.north - (span * top) / heightPx, south: b.south + (span * bottom) / heightPx };
}

/**
 * 공고를 화면 y 비율(focusY, 0 = 맨 위)에 두려면 지도 가운데 위도를 어디로 옮길지(확정안 JobMap: 고른 핀을 위 막대와 판 사이 가운데로).
 * north · south = 지금 보이는 위 · 아래 끝 위도
 */
export function focusCenterLat(pinLat: number, north: number, south: number, focusY: number): number {
  return pinLat - (0.5 - focusY) * (north - south);
}

/**
 * 가까운 핀 묶기(확정안 JobMap groups): 바둑판 칸으로 나누면 칸 경계 양쪽 핀이 겹쳐 보여서,
 * 먼저 놓인 핀에서 가로 cellW · 세로 cellH(화면 px) 안이면 그 묶음에 넣는다. 묶음 자리는 든 핀의 가운데.
 */
export function groupOnScreen<T>(pts: { item: T; x: number; y: number }[], cellW: number, cellH: number): { items: T[]; x: number; y: number }[] {
  const cells: { ax: number; ay: number; pts: { item: T; x: number; y: number }[] }[] = [];
  for (const p of pts) {
    const hit = cells.find((c) => Math.abs(c.ax - p.x) < cellW && Math.abs(c.ay - p.y) < cellH);
    if (hit) hit.pts.push(p);
    else cells.push({ ax: p.x, ay: p.y, pts: [p] });
  }
  return cells.map(({ pts: g }) => ({
    items: g.map((p) => p.item),
    x: g.reduce((s, p) => s + p.x, 0) / g.length,
    y: g.reduce((s, p) => s + p.y, 0) / g.length,
  }));
}

/** 주소 쿼리 문자열("?..." 또는 "...") → 지도 조건. 같은 이름이 두 번 오면 서버(page.tsx one())처럼 첫 값을 쓴다.
 *  공고를 보고 뒤로 왔을 때 화면이 주소(바꿔 둔 알약 · 검색어 · 직종)에서 조건을 다시 읽는 데 쓴다 */
export function appMapFilterFromSearch(search: string, defaultRegion?: Region | null): AppMapFilter {
  const sp: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(search.slice(0, 2000))) if (!(k in sp)) sp[k] = v;
  return resolveAppMapFilter(sp, defaultRegion);
}

/** DB 함수 job_map_list 가 한 번에 주는 최대 건수(0112_job_map.sql: limit least($8, 50)) */
export const MAP_LIST_DB_PAGE = 50;

/**
 * 첫 쪽(offset 부터 firstCount 건, 네모 안 전체 total)을 받은 뒤, limit 건을 채우려면 더 받아야 할 쪽들(첫 쪽 기준 상대 offset · 건수).
 * 첫 쪽이 덜 찼거나(끝까지 받음) 이미 limit 을 채웠으면 빈 배열
 */
export function morePages(limit: number, offset: number, firstCount: number, total: number, pageSize: number = MAP_LIST_DB_PAGE): { at: number; size: number }[] {
  const firstSize = Math.min(limit, pageSize);
  if (firstCount < firstSize) return [];
  const want = Math.min(limit, Math.max(0, total - offset));
  const out: { at: number; size: number }[] = [];
  for (let at = firstSize; at < want; at += pageSize) out.push({ at, size: Math.min(pageSize, want - at) });
  return out;
}

/** 여러 쪽을 이어 붙이며 같은 공고(id)는 앞의 것만 둔다(쪽 사이에 공고가 바뀌어 겹쳐 와도 줄이 두 번 서지 않게) */
export function mergeById<T extends { id: string }>(...pages: T[][]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages) for (const item of page) if (!seen.has(item.id)) {
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** 한국 둘레(services/job-map.service.ts KOREA 와 같은 값 — 서버가 네모를 이만큼 자른다) */
const KOREA_BOX: LatLngBox = { west: 123.5, south: 32.5, east: 132.5, north: 39.5 };

/** 서버가 네모를 자르는 것과 같이(clampBbox). 못 자르면 null */
export function clampMapBox(b: LatLngBox): LatLngBox | null {
  const out = {
    west: Math.max(KOREA_BOX.west, Math.min(b.west, b.east)),
    east: Math.min(KOREA_BOX.east, Math.max(b.west, b.east)),
    south: Math.max(KOREA_BOX.south, Math.min(b.south, b.north)),
    north: Math.min(KOREA_BOX.north, Math.max(b.south, b.north)),
  };
  return out.west < out.east && out.south < out.north ? out : null;
}

/**
 * 핀 묶음을 부를 때 보낸 네모 · 칸 크기 → 서버가 실제로 쓴 칸 크기(도).
 * /api/jobs/map 은 칸을 5도 아래 · (자른 네모 긴 변 / 200) 위로 맞추고, DB(job_map_groups)는 0.00001 아래로 내리지 않는다
 */
export function serverCellSpan(sentBox: LatLngBox, sentCell: number): number {
  const b = clampMapBox(sentBox);
  const minCell = b ? Math.max(b.east - b.west, b.north - b.south) / 200 : 0;
  const cell = Math.max(minCell, Number.isFinite(sentCell) && sentCell > 0 ? Math.min(sentCell, 5) : 0.01);
  return Math.max(cell, 0.00001);
}

/**
 * 서버 묶음 핀(칸 안 공고의 평균 자리)이 든 칸의 네모. DB 가 칸을 floor(lng / cell) · floor(lat / cell) 로 나누므로(0112_job_map.sql job_map_groups)
 * 같은 식으로 칸 경계를 잡고, 묶음을 센 네모(within, 서버가 자른 것) 안으로 자른다. 평균 자리는 늘 그 칸 안에 있다
 */
export function groupCellBox(lat: number, lng: number, cell: number, within: LatLngBox | null): LatLngBox {
  const gx = Math.floor(lng / cell);
  const gy = Math.floor(lat / cell);
  const box = { west: gx * cell, east: (gx + 1) * cell, south: gy * cell, north: (gy + 1) * cell };
  if (!within) return box;
  return {
    west: Math.max(box.west, within.west),
    east: Math.min(box.east, within.east),
    south: Math.max(box.south, within.south),
    north: Math.min(box.north, within.north),
  };
}

/** "이 근처 공고 N건" 숫자. 받은 공고가 상한에 걸려 더 있을 수 있으면 "N건+"(0건이면 + 를 붙이지 않는다) */
export const countText = (count: number, capped: boolean) => `${count.toLocaleString("ko-KR")}건${capped && count > 0 ? "+" : ""}`;
