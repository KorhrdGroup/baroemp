"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Hourglass, Landmark, List as ListIcon, LocateFixed, type LucideIcon, Map as MapIcon, Minus, Plus, Search, Sun, Sunrise, Sunset, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { appCategoryName, appJobsHref, appJobsSearch, appRegionLabel, cleanAppJobsKeyword } from "@/lib/app-shell/app-jobs-view";
import {
  APP_MAP_HOURS,
  appMapFilterFromSearch,
  appMapHref,
  appMapIgnoredLabels,
  appMapServerFilter,
  clampMapBox,
  countText,
  focusCenterLat,
  groupCellBox,
  groupOnScreen,
  mergeById,
  needsScreenFilter,
  passesScreenFilter,
  serverCellSpan,
  uncoveredBox,
  type AppMapFilter,
  type LatLngBox,
} from "@/lib/app-shell/app-job-map-view";
import type { Region } from "@/types";
import { loadKakaoMaps, type KakaoCustomOverlay, type KakaoMap, type KakaoMaps } from "@/features/jobs/map/kakao-maps";
import { cellSize, dropBlockedMapGroups, dropBlockedMapJobs, pinPay, type JobMapGroup } from "@/features/jobs/map/job-map-types";
import { MyLocationDot } from "@/features/jobs/map/job-map-pins";
import { ensureLocationConsent, hasLocationConsentNow, LOCATION_DECLINED_NOTICE, noteLocationUse } from "@/features/location-consent/location-consent-ask";
import type { JobMapInitial } from "@/features/jobs/map/job-map-screen";
import { useSavedJobs } from "./app-home-parts";
import { AppJobsEmpty } from "./app-jobs-parts";
import type { AppMapJob } from "./app-job-map-data";
import { MAP_CATEGORIES, MapCategoryIcon, MapClusterPin, MapFeedItem, MapJobPin, MapTownSheet } from "./app-job-map-parts";
import { canReadDeviceLocation, deviceLocationPermission, readDeviceLocation } from "@/lib/app-shell/device-location";
import { SWIPE_DECIDE_PX, SWIPE_EDGE_PX, isHorizontalRightSwipe, isSwipeBack } from "@/lib/app-shell/swipe-back";

/*
  앱 일자리 지도 — 확정안(draft/app-home lists.tsx ListC 지도 + map.tsx MapScreen look="c", 12/9 9차). (site)/jobs/map/page.tsx 가 앱 요청일 때만 그린다.
  웹 · 모바일웹 지도(features/jobs/map/job-map-screen.tsx)는 그대로.
  화면 가득 카카오맵(아래 탭 위까지) → 위에 떠 있는 둥근 막대(동네 ▾ | 검색)와 알약(오전만 · 오후만 · 하루 종일 · 하루 4시간 이하 · 공공 일자리, 앞에 색 그림)
  → 아래에서 끌어 올리는 판(작게 · 반 · 끝까지): 맨 위 직종 칸 여덟, "이 근처 공고 N건", 공고 줄(글자만 + 별) → 판 위에 "목록" · 크게/작게 · 내 위치.
  판을 끝까지 올리면 지도를 다 가리고(위 막대 뒤 흰 바탕) 아래 가운데 "지도" 단추로 반쯤 내린다.

  데이터(웹 지도와 같은 것을 쓴다):
  - 핀 묶음: 지도를 멈출 때마다 /api/jobs/map(parts=groups, DB 함수 job_map_groups). "○건"은 서버가 센 수
  - 판 공고 줄: GET /api/jobs/map/app(DB 함수 job_map_list + 근무 요일 · 시간 · 들어온 날). 위 막대 · 판에 가리지 않은 곳만, 그 가운데에서 가까운 순.
    서버 액션은 한 번에 하나씩만 가 지도 끌기 · 핀 누르기 · 찜이 서로 기다려서 GET 으로 부르고, 새 요청이 나가면 옛 요청은 끊는다(AbortController)
  - 근무시간 · 공공 일자리 알약: 지도 데이터에 거를 값이 없어, 켜면 보이는 네모 안 공고를 가운데에서 가까운 순 300건까지 받아 화면에서 거르고 화면에서 묶는다
    (확정안 JobMap 의 묶기. DB 는 한 번에 50건이라 서버가 50건씩 나눠 받는다). 네모 안 공고가 300건을 넘으면 그 안에서만 고른 것이라 "N건+"로 적고 판에 알린다.
  - 서버 묶음 핀을 누르면 DB 가 묶은 칸 그대로(floor(경도 / 칸) · floor(위도 / 칸), groupCellBox)의 공고를 판에 보인다
  조건은 앱 일자리 목록과 같은 주소 이름이고(목록 ↔ 지도가 이어진다), 지도 자리(lat · lng · level)도 주소에 적어 공고를 보고 뒤로 와도 그대로다.
  알약 · 검색어 · 직종은 주소만 바꿔 적어(replaceState) 뒤로 오면 서버가 처음 값으로 그리므로, 처음 그릴 때 주소에서 조건을 다시 읽는다.
  확정안과 다르게 한 것: "약 ○km"(집에서의 거리) · "우리 집" 핀 · 가까운 순(집 기준)은 집 위치가 없어 뺐고, 오른쪽 아래 단추는 "우리 집으로" 대신 내 위치(웹 지도와 같다).
  동네는 지도를 그 동네로 옮기는 것이다(지도는 보이는 네모가 동네를 대신한다 — 웹 지도와 같다).
*/

type Overlay = { key: string; el: HTMLElement; ov: KakaoCustomOverlay; pin: Pin };
/** 지도 위 핀 하나(공고 하나 또는 묶음) */
type Pin = {
  key: string;
  lat: number;
  lng: number;
  count: number;
  job: Pick<AppMapJob, "id" | "category" | "company" | "pay"> | null;
  /** 화면에서 묶은 핀이면 든 공고 번호들(근무시간 · 공공 일자리 거르기 때) */
  ids: string[] | null;
  /** 서버 묶음 칸(서버가 쓴 칸 크기 · 묶음을 센 네모). 가장 가까이에서 묶음을 누르면 이 칸 안 공고를 판에 보인다 */
  cell: { size: number; within: LatLngBox | null } | null;
};
/** 고른 핀. more = 받은 것보다 더 있다(상한에 걸림, 제목 "N건+") */
type Sel = { key: string; count: number; jobs: AppMapJob[] | null; more: boolean };
type View = { box: LatLngBox; level: number; w: number; h: number; lat: number; lng: number };

/** 판 공고 한 번에(확정안 PAGE) */
const PAGE = 15;
/** 화면 거르기 때 받는 공고 수(가운데에서 가까운 순). 묶음 핀을 눌러 받는 상한도 같다(서버 APP_MAP_MAX_LIMIT 와 같은 값) */
const SCREEN_LIMIT = 300;
/** 서버 묶음 칸(화면 px). 확정안 C 핀은 말풍선이 넓어 웹 지도(88)보다 조금 크게 */
const SERVER_CELL_PX = 112;
/** 화면 묶기 칸(확정안 CELLS.c). named = 회사 이름까지 붙는 배율의 세로 */
const CELL = { w: 124, h: 72, named: 96 };
/**
 * 이 배율(카카오 level)부터 핀에 회사 이름을 적는다(확정안 NAME_Z = 15).
 * 카카오 level 1 은 0.25m/px 이고 한 단계마다 두 배, 웹 지도 zoom z 는 위도 37° 에서 약 125km/2^z per px → z ≈ 19.9 − level. z15 ≈ level 5(12/9)
 */
const NAME_LEVEL = 5;
/** 이보다 가까우면 묶음을 눌러도 더 키우지 않고 그 자리 공고를 판에 보인다 */
const MIN_ZOOM_LEVEL = 2;
const SEARCH_DELAY_MS = 450;
const NOTICE_SEEN_KEY = "appJobMapNoticeSeen";

/** 지도 위에 뜨는 흰 막대(그림자). 확정안 FLOAT */
const FLOAT = "pointer-events-auto rounded-2xl bg-white shadow-[0_2px_10px_rgba(0,0,0,0.14)]";

/** 알약 앞 작은 그림(12/9). 다 파라면 단조로워 저마다 어울리는 색으로 */
const QUICK_ICON: Record<string, { Icon: LucideIcon; color: string }> = {
  "h:morning": { Icon: Sunrise, color: "text-amber-500" },
  "h:afternoon": { Icon: Sunset, color: "text-orange-600" },
  "h:full": { Icon: Sun, color: "text-red-500" },
  "h:short": { Icon: Hourglass, color: "text-violet-500" },
  p: { Icon: Landmark, color: "text-emerald-600" },
};

const n = (v: number) => v.toLocaleString("ko-KR");
/** 서버 묶음 · 판 공고를 부를 때 네모 자릿수(같은 자리는 같은 주소가 되어 공용 캐시에 맞는다) */
const BOX_DIGITS = 5;
const boxParam = (b: LatLngBox) => [b.west, b.south, b.east, b.north];
const boxCenter = (b: LatLngBox) => ({ lat: (b.north + b.south) / 2, lng: (b.west + b.east) / 2 });
const inBox = (b: LatLngBox, lat: number, lng: number) => lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;

/** 판 공고 줄 읽기(GET /api/jobs/map/app). 조건은 지도 데이터가 거르는 것만 보낸다 */
async function fetchMapJobs(
  q: {
    f: AppMapFilter;
    box: LatLngBox;
    center: { lat: number; lng: number };
    limit: number;
    offset?: number;
    digits?: number;
    /** 회원이 차단한 사업자 — 받은 줄에서 뺀다(응답은 공용 캐시라 서버가 회원별로 거르지 않는다) */
    blocked: ReadonlySet<string>;
  },
  signal: AbortSignal,
): Promise<{ jobs: AppMapJob[]; total: number }> {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(appMapServerFilter(q.f.list))) if (v) p.set(k, v);
  p.set("bbox", boxParam(q.box).map((v) => v.toFixed(q.digits ?? BOX_DIGITS)).join(","));
  p.set("center", `${q.center.lng.toFixed(5)},${q.center.lat.toFixed(5)}`);
  p.set("limit", String(q.limit));
  if (q.offset) p.set("offset", String(q.offset));
  const res = await fetch(`/api/jobs/map/app?${p}`, { signal });
  if (!res.ok) throw new Error(`지도 공고 ${res.status}`);
  const data = (await res.json()) as { jobs: AppMapJob[]; total: number };
  const jobs = dropBlockedMapJobs(data.jobs, q.blocked);
  return jobs === data.jobs ? data : { jobs, total: Math.max(0, data.total - (data.jobs.length - jobs.length)) };
}

/** 주소에 적힌 마지막 지도 자리(공고를 보고 뒤로 와 Next 가 처음 값으로 다시 그려도 그 자리에서 연다). 웹 지도와 같은 범위 검사 */
function viewFromLocation(): { lat: number; lng: number; level: number } | null {
  const p = new URLSearchParams(window.location.search);
  const lat = Number(p.get("lat"));
  const lng = Number(p.get("lng"));
  const level = Number(p.get("level"));
  if (!p.get("lat") || !p.get("lng") || !(lat > 32 && lat < 39.5 && lng > 123.5 && lng < 132.5)) return null;
  return { lat, lng, level: Number.isInteger(level) && level >= 1 && level <= 13 ? level : 6 };
}

export interface AppJobMapProps {
  initial: JobMapInitial;
  /** 지금 동네의 가운데(같은 동네를 다시 고르면 여기로 되돌린다) */
  townView: JobMapInitial;
  filter: AppMapFilter;
  defaultRegion: Region | null;
  /** 일자리 목록의 "지도로 보기"로 들어왔는지 — 그렇고 목록 조건을 그대로 두었으면 "목록"은 뒤로 가기 */
  fromList: boolean;
  /** 직업진단에서 온 6자리 직종 코드의 이름 */
  codeName?: string;
  viewerId: string | null;
  savedIds: string[];
  /** 회원이 "이 사장님 공고 안 보기"로 차단한 사업자 id(설계 4-2). 손님은 빈 배열 */
  blockedBusinessIds?: string[];
}

export function AppJobMap({
  initial,
  townView,
  filter: initialFilter,
  defaultRegion,
  fromList,
  codeName,
  viewerId,
  savedIds,
  blockedBusinessIds,
}: AppJobMapProps) {
  const [blocked] = useState<ReadonlySet<string>>(() => new Set(blockedBusinessIds ?? []));
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KakaoMap | null>(null);
  const [maps, setMaps] = useState<KakaoMaps | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  /* ---------- 조건 ---------- */
  // 처음 그릴 때 주소에서 조건을 다시 읽는다: 알약 · 검색어 · 직종은 replaceState 로만 적어, 공고를 보고 뒤로 오면 서버 값(initialFilter)은 옛 조건이다.
  // window.location 이 아니라 useSearchParams 로 읽는다 — 동네를 골라 router.replace 로 새로 그릴 때 Next 는 그린 뒤에야 주소창을 바꿔,
  // window.location 에는 옛 동네가 남아 있었다(12/9 재리뷰). useSearchParams 는 그리는 중에도 새 주소이고 replaceState 도 따라간다.
  // 서버에서 그릴 때 · 처음 열 때는 주소와 서버 값이 같다(같은 함수로 읽는다)
  const searchParams = useSearchParams();
  const [start] = useState<AppMapFilter>(() => appMapFilterFromSearch(`?${searchParams.toString()}`, defaultRegion));
  const [f, setF] = useState<AppMapFilter>(start);
  const fRef = useRef(f);
  useEffect(() => {
    fRef.current = f;
  });
  const [q, setQ] = useState(start.list.keyword);
  const screenMode = needsScreenFilter(f);
  // 서버(지도 데이터)가 거르는 조건의 열쇠. 바뀌면 다시 묻는다
  const serverKey = JSON.stringify(appMapServerFilter(f.list));

  /* ---------- 판 ---------- */
  const [H, setH] = useState(0);
  const [topH, setTopH] = useState(0);
  const [snap, setSnap] = useState<"peek" | "half" | "full">("half");
  const [dragH, setDragH] = useState<number | null>(null);
  const snaps = { peek: 136, half: Math.round(H * 0.46), full: Math.max(H - topH, 240) };
  const sheetH = dragH ?? snaps[snap];
  const filled = snap === "full" && dragH === null;
  // 핀을 고르면 위 막대와 판(반) 사이 가운데로 옮긴다. 판 위에 뜨는 "목록" 단추(높이 48 + 아래 12) 위까지만
  const FAB_H = 60;
  // 판이 가린 만큼은 빼고 세되, 반보다 높이 올려도 반일 때 보이던 자리로 센다(확정안 12/3 — 올리는 건 목록을 더 보려는 것)
  const coverH = Math.min(sheetH, snaps.half);
  // 위 막대 · 판이 가린 띠(px). 처음 잴 때까지 null — 판 높이를 알기 전에 공고를 한 번 불렀다가 다시 부르지 않게
  const [cover, setCover] = useState<{ top: number; bottom: number } | null>(null);

  /* ---------- 데이터 ---------- */
  const [view, setView] = useState<View | null>(null);
  const [groups, setGroups] = useState<{ groups: JobMapGroup[]; cell: { size: number; within: LatLngBox | null } } | null>(null);
  // at = 받을 때의 지도 자리(핀은 그 자리 기준으로 묶는다 — 확대 뒤 옛 공고로 한 번, 새 공고로 또 한 번 다시 묶여 두 번 튀지 않게)
  const [screenRows, setScreenRows] = useState<{ jobs: AppMapJob[]; total: number; at: View } | null>(null);
  /** end = 더 받을 쪽이 없다(빈 쪽이 왔다) */
  const [list, setList] = useState<{ jobs: AppMapJob[]; total: number; key: string; end: boolean } | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [townOpen, setTownOpen] = useState(false);
  const [myDot, setMyDot] = useState<{ el: HTMLElement; ov: KakaoCustomOverlay } | null>(null);
  const myDotRef = useRef<{ el: HTMLElement; ov: KakaoCustomOverlay } | null>(null);
  const saves = useSavedJobs(viewerId, savedIds);

  // 지도 화면이 떠 있는 동안 뒤 화면이 굴러가지 않게. 판 높이 재기
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      setH(root.current?.clientHeight ?? 0);
      setTopH(topRef.current?.offsetHeight ?? 0);
      mapRef.current?.relayout();
    });
    if (root.current) ro.observe(root.current);
    if (topRef.current) ro.observe(topRef.current);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      ro.disconnect();
      html.style.overflow = prev;
    };
  }, []);

  // 판을 옮기면 가린 띠가 바뀐다 — 다 옮기고 잠시 뒤 한 번만 다시 센다(끄는 동안 매번 묻지 않게). 처음 잰 값은 곧바로
  const measured = H > 0;
  useEffect(() => {
    if (!measured) return;
    const t = setTimeout(
      () => setCover((c) => (c && c.top === topH && c.bottom === coverH ? c : { top: topH, bottom: coverH })),
      cover ? 250 : 0,
    );
    return () => clearTimeout(t);
    // cover 는 처음인지만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured, topH, coverH]);

  /* ---------- 카카오맵 ---------- */
  useEffect(() => {
    let cancelled = false;
    loadKakaoMaps()
      .then((m) => {
        if (cancelled || !mapEl.current) return;
        const start = viewFromLocation() ?? { lat: initial.lat, lng: initial.lng, level: initial.level };
        const map = new m.Map(mapEl.current, { center: new m.LatLng(start.lat, start.lng), level: start.level });
        map.setMaxLevel(13);
        mapRef.current = map;
        setMaps(m);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "지도를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [initial.lat, initial.lng, initial.level]);

  // 동네를 골라 새 주소로 옮겨 가는 중이면 주소를 적지 않는다 — Next 는 replaceState 를 "복원"으로 받아 진행 중인 이동을 버린다(12/9 재리뷰)
  const leaving = useRef(false);
  /** 지금 자리 · 조건을 주소에 적는다(공고를 보고 뒤로 와도 그대로). state 를 null 로 넘겨야 Next 라우터도 바뀐 주소를 안다 */
  const writeUrl = useCallback(
    (next: AppMapFilter) => {
      if (leaving.current) return;
      const map = mapRef.current;
      const c = map?.getCenter();
      const href = appMapHref(next, defaultRegion, {
        fromList,
        view: map && c ? { lat: c.getLat(), lng: c.getLng(), level: map.getLevel() } : undefined,
      });
      window.history.replaceState(null, "", href);
    },
    [defaultRegion, fromList],
  );

  // 지도를 멈출 때마다(끌기 · 확대 끝) 보이는 네모를 적어 두고 주소에 자리를 적는다
  useEffect(() => {
    const map = mapRef.current;
    const el = mapEl.current;
    if (!maps || !map || !el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onIdle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const b = map.getBounds();
        const sw = b.getSouthWest();
        const ne = b.getNorthEast();
        const c = map.getCenter();
        setView({
          box: { south: sw.getLat(), west: sw.getLng(), north: ne.getLat(), east: ne.getLng() },
          level: map.getLevel(),
          w: el.clientWidth,
          h: el.clientHeight,
          lat: c.getLat(),
          lng: c.getLng(),
        });
        writeUrl(fRef.current);
      }, 200);
    };
    const onClick = () => setSel(null);
    maps.event.addListener(map, "idle", onIdle);
    maps.event.addListener(map, "click", onClick);
    onIdle();
    return () => {
      clearTimeout(timer);
      maps.event.removeListener(map, "idle", onIdle);
      maps.event.removeListener(map, "click", onClick);
    };
  }, [maps, writeUrl]);

  /** 위 막대 · 판(반까지)에 가리지 않은 네모 */
  const visible = useMemo(() => (view && cover ? uncoveredBox(view.box, view.h, cover.top, cover.bottom) : null), [view, cover]);
  const ready = cover !== null;

  /* ---------- 핀 데이터 ---------- */
  useEffect(() => {
    if (!view || !visible) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        if (needsScreenFilter(fRef.current)) {
          // 화면 거르기: 보이는 네모 안 공고를 보이는 곳 가운데에서 가까운 순으로 받아 화면에서 거르고 묶는다
          const res = await fetchMapJobs({ blocked, f: fRef.current, box: view.box, center: boxCenter(visible), limit: SCREEN_LIMIT }, ac.signal);
          if (ac.signal.aborted) return;
          setScreenRows({ ...res, at: view });
          setGroups(null);
        } else {
          const params = new URLSearchParams();
          for (const [k, v] of Object.entries(appMapServerFilter(fRef.current.list))) if (v) params.set(k, v);
          const sentBox = boxParam(view.box).map((v) => v.toFixed(BOX_DIGITS));
          const sentCell = cellSize(view.box.east - view.box.west, view.w, SERVER_CELL_PX).toFixed(6);
          params.set("bbox", sentBox.join(","));
          params.set("center", `${view.lng.toFixed(5)},${view.lat.toFixed(5)}`);
          params.set("cell", sentCell);
          params.set("parts", "groups");
          const res = await fetch(`/api/jobs/map?${params}`, { signal: ac.signal });
          if (!res.ok) throw new Error();
          const data = (await res.json()) as { groups?: JobMapGroup[] };
          if (ac.signal.aborted) return;
          // 서버가 실제로 쓴 칸(크기 · 자른 네모)을 적어 둔다 — 묶음을 누르면 그 칸 경계 그대로 공고를 받는다
          const [west, south, east, north] = sentBox.map(Number);
          const within = clampMapBox({ west, south, east, north });
          setGroups({ groups: dropBlockedMapGroups(data.groups ?? [], blocked), cell: { size: within ? serverCellSpan(within, Number(sentCell)) : Number(sentCell), within } });
          setScreenRows(null);
        }
        setFetchError(null);
      } catch {
        if (!ac.signal.aborted) setFetchError("공고를 불러오지 못했어요. 잠시 뒤 지도를 다시 움직여 보세요.");
      }
    }, 0);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
    // visible 은 판을 옮길 때도 바뀌지만, 핀은 지도 네모 · 조건이 바뀔 때만 다시 받는다(ready = 가린 띠를 처음 잼)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, serverKey, screenMode, ready]);

  /* ---------- 판 공고(서버 묶음일 때) ---------- */
  const listKey = visible && !screenMode ? `${serverKey}|${boxParam(visible).map((v) => v.toFixed(BOX_DIGITS)).join(",")}` : "";
  const moreAc = useRef<AbortController | null>(null);
  useEffect(() => {
    moreAc.current?.abort();
    if (!visible || screenMode) return;
    const ac = new AbortController();
    fetchMapJobs({ blocked, f: fRef.current, box: visible, center: boxCenter(visible), limit: PAGE }, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setList({ ...res, key: listKey, end: res.jobs.length === 0 });
      })
      .catch(() => {
        if (ac.signal.aborted) return;
        // 옛 자리의 수 · 공고를 계속 보이지 않게 비운다(제목은 "찾는 중"으로 돌아간다)
        setList(null);
        setFetchError("공고를 불러오지 못했어요. 잠시 뒤 지도를 다시 움직여 보세요.");
      });
    return () => ac.abort();
    // listKey 가 네모 · 조건을 다 담는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  const loadMore = () => {
    if (!visible || !list || moreBusy || list.end) return;
    const key = list.key;
    const ac = new AbortController();
    moreAc.current = ac;
    setMoreBusy(true);
    fetchMapJobs({ blocked, f: fRef.current, box: visible, center: boxCenter(visible), limit: PAGE, offset: list.jobs.length }, ac.signal)
      .then((res) =>
        setList((prev) => {
          if (!prev || prev.key !== key) return prev;
          // 같은 공고가 다시 오면 빼고(줄 key 가 겹치지 않게), 새 공고가 없으면 더 보기를 감춘다
          const jobs = mergeById(prev.jobs, res.jobs);
          return { ...prev, jobs, end: jobs.length === prev.jobs.length };
        }),
      )
      .catch(() => {
        if (!ac.signal.aborted) setFetchError("공고를 더 불러오지 못했어요.");
      })
      .finally(() => {
        if (moreAc.current === ac) setMoreBusy(false);
      });
  };

  /* ---------- 화면 거르기 · 묶기 ---------- */
  const passed = useMemo(() => (screenRows ? screenRows.jobs.filter((j) => passesScreenFilter(j, f)) : []), [screenRows, f]);
  const pins = useMemo<Pin[]>(() => {
    if (screenMode) {
      if (!screenRows) return [];
      const { box, w, h, level } = screenRows.at;
      const pts = passed.map((j) => ({ item: j, x: ((j.lng - box.west) / (box.east - box.west)) * w, y: ((box.north - j.lat) / (box.north - box.south)) * h }));
      return groupOnScreen(pts, CELL.w, level <= NAME_LEVEL ? CELL.named : CELL.h).map(({ items }) => ({
        key: items.length === 1 ? items[0].id : `s:${items[0].id}:${items.length}`,
        lat: items.reduce((s, j) => s + j.lat, 0) / items.length,
        lng: items.reduce((s, j) => s + j.lng, 0) / items.length,
        count: items.length,
        job: items.length === 1 ? items[0] : null,
        ids: items.map((j) => j.id),
        cell: null,
      }));
    }
    if (!groups) return [];
    return groups.groups.map((g) => {
      const single = g.count === 1 && g.job;
      return {
        key: single ? g.job!.id : `g:${g.lat.toFixed(6)},${g.lng.toFixed(6)},${g.count}`,
        lat: g.lat,
        lng: g.lng,
        count: g.count,
        job: single ? { id: g.job!.id, category: g.job!.jobCategory, company: g.job!.companyName, pay: pinPay(g.job!) } : null,
        ids: single ? [g.job!.id] : null,
        cell: groups.cell,
      };
    });
  }, [screenMode, screenRows, passed, groups]);

  /* ---------- 핀을 지도에 단다(카카오 겹그림 안은 React 포털로 그린다) ---------- */
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const overlaysRef = useRef<Overlay[]>([]);
  // 확대 · 축소 때 깜빡이지 않게(12/9 앱 확인):
  //  - 같은 key 의 핀은 지우지 않고 그대로 두고(자리만 옮김), 없어진 핀만 떼고 새 핀만 붙인다
  //  - 그리기 전(layout effect)에 붙여, 새 핀 안의 React 그림이 같은 화면에 함께 나온다(빈 칸이 한 번 보이지 않게)
  useLayoutEffect(() => {
    const map = mapRef.current;
    if (!maps || !map) return;
    const old = new Map(overlaysRef.current.map((o) => [o.key, o]));
    const next = pins.map((pin) => {
      const prev = old.get(pin.key);
      if (prev) {
        old.delete(pin.key);
        if (prev.pin.lat !== pin.lat || prev.pin.lng !== pin.lng) prev.ov.setPosition(new maps.LatLng(pin.lat, pin.lng));
        return { ...prev, pin };
      }
      const el = document.createElement("div");
      const ov = new maps.CustomOverlay({ position: new maps.LatLng(pin.lat, pin.lng), content: el, zIndex: pin.count > 1 ? 1 : 2, clickable: true });
      ov.setMap(map);
      return { key: pin.key, el, ov, pin };
    });
    old.forEach((o) => o.ov.setMap(null));
    overlaysRef.current = next;
    setOverlays(next);
  }, [maps, pins]);
  useEffect(
    () => () => {
      overlaysRef.current.forEach((o) => o.ov.setMap(null));
      overlaysRef.current = [];
    },
    [],
  );
  // 고른 핀은 맨 위로(그리기 전에 — 새로 붙은 고른 핀이 한 화면 동안 깔리지 않게)
  useLayoutEffect(() => {
    for (const o of overlays) o.ov.setZIndex(o.key === sel?.key ? 3 : o.pin.count > 1 ? 1 : 2);
  }, [overlays, sel?.key]);

  /** 고른 핀을 위 막대와 판(반) 사이 가운데로 옮긴다 */
  const focusPin = (pin: Pin) => {
    const map = mapRef.current;
    if (!maps || !map || !view || !H) return;
    const focusY = (topH + (H - snaps.half - FAB_H)) / 2 / H;
    map.panTo(new maps.LatLng(focusCenterLat(pin.lat, view.box.north, view.box.south, focusY), pin.lng));
  };

  const selAc = useRef<AbortController | null>(null);
  const onPinClick = (pin: Pin) => {
    const map = mapRef.current;
    if (!maps || !map) return;
    if (pin.count > 1 && map.getLevel() > MIN_ZOOM_LEVEL) {
      // 묶음은 그 자리로 두 단계 키운다(확정안)
      setSel(null);
      map.setLevel(Math.max(1, map.getLevel() - 2), { anchor: new maps.LatLng(pin.lat, pin.lng), animate: true });
      return;
    }
    setLimit(PAGE);
    if (snap !== "half") setSnap("half");
    focusPin(pin);
    selAc.current?.abort();
    if (pin.ids && screenRows) {
      const ids = new Set(pin.ids);
      setSel({ key: pin.key, count: pin.count, jobs: passed.filter((j) => ids.has(j.id)), more: false });
      return;
    }
    // 서버 묶음: DB 가 묶은 칸 경계 그대로(공고 하나면 그 공고만) 받아 판에 보인다. 300건(받는 상한)이 넘으면 "N건+"
    setSel({ key: pin.key, count: pin.count, jobs: null, more: false });
    const box = pin.cell
      ? groupCellBox(pin.lat, pin.lng, pin.cell.size, pin.cell.within)
      : { west: pin.lng - 0.00005, east: pin.lng + 0.00005, south: pin.lat - 0.00005, north: pin.lat + 0.00005 };
    const ac = new AbortController();
    selAc.current = ac;
    fetchMapJobs({ blocked, f: fRef.current, box, center: { lat: pin.lat, lng: pin.lng }, limit: Math.min(Math.max(pin.count, 5), SCREEN_LIMIT), digits: 7 }, ac.signal)
      .then((res) => {
        const jobs = pin.job ? res.jobs.filter((j) => j.id === pin.job!.id) : res.jobs;
        setSel((s) => (s?.key === pin.key ? { ...s, jobs, more: !pin.job && res.total > jobs.length } : s));
      })
      .catch(() => {
        if (!ac.signal.aborted) setSel((s) => (s?.key === pin.key ? { ...s, jobs: [] } : s));
      });
  };

  /* ---------- 조건 바꾸기 ---------- */
  const apply = (next: AppMapFilter) => {
    setF(next);
    setSel(null);
    setLimit(PAGE);
    writeUrl(next);
  };

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const t = timer;
    return () => clearTimeout(t.current);
  }, []);
  // 검색어는 글자마다 지도를 다시 묻지 않게 손을 멈추면(또는 엔터) 건다(앱 일자리 목록과 같은 다듬기)
  const commit = (text: string) => {
    clearTimeout(timer.current);
    const keyword = cleanAppJobsKeyword(text);
    if (keyword === fRef.current.list.keyword) return;
    apply({ ...fRef.current, list: { ...fRef.current.list, keyword } });
  };
  const search = (text: string) => {
    setQ(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(text), SEARCH_DELAY_MS);
  };

  /** 조건 모두 풀기(확정안 reset): 동네(지도 자리)는 두고 검색어 · 직종 · 근무시간 · 공공 일자리 · 목록에서 온 조건을 푼다 */
  const reset = () => {
    clearTimeout(timer.current);
    setQ("");
    apply({
      list: { ...f.list, keyword: "", category: [], work: "", beginner: false, closingSoon: false, direct: false, pay: "", payMin: undefined },
      hours: "",
      publicOnly: false,
    });
  };

  /** 동네를 고르면 그 동네로 지도를 옮긴다 — 서버가 그 시·군·구 가운데를 다시 잡는다(웹 지도와 같은 길) */
  const pickTown = (region: Region | "", sgg: string) => {
    const now = fRef.current.list;
    const map = mapRef.current;
    if (maps && map && region === now.region && (sgg ? now.sgg.length === 1 && now.sgg[0] === sgg : now.sgg.length === 0)) {
      // 같은 동네를 다시 고르면 옮겨 다닌 지도를 그 동네 가운데로 되돌린다(주소 · 처음 자리가 같아 새로 그리지 않는다)
      map.setLevel(townView.level);
      map.setCenter(new maps.LatLng(townView.lat, townView.lng));
      return;
    }
    const next: AppMapFilter = { ...fRef.current, list: { ...fRef.current.list, region, sgg: region && sgg ? [sgg] : [] } };
    // 동네를 바꿨으니 "목록"은 뒤로 가기가 아니라 새 조건의 목록으로(from 을 뗀다)
    // 걸려 있는 검색어 타이머를 지우고, 새 지도가 그려질 때까지 주소 기록을 멈춘다(새 지도는 key 가 바뀌어 새로 만들어진다).
    // 이동이 실패해 이 지도가 남으면 잠시 뒤 다시 적게 한다
    clearTimeout(timer.current);
    leaving.current = true;
    setTimeout(() => {
      leaving.current = false;
    }, 20000);
    router.replace(appMapHref(next, defaultRegion), { scroll: false });
  };

  const goList = () => {
    // 목록에서 왔고 목록 조건을 그대로 두었으면 뒤로(목록이 보던 자리 그대로). 아니면 지금 조건의 목록으로
    if (fromList && appJobsSearch(f.list, defaultRegion) === appJobsSearch(initialFilter.list, defaultRegion) && window.history.length > 1) router.back();
    else router.push(appJobsHref(f.list, defaultRegion));
  };

  /* ---------- 판을 오른쪽으로 밀어 뒤로(12-11 요청 — 지도는 끌어 움직이는 곳이라 흰 판에서만) ---------- */
  // 미는 동안 판 위치는 상태 대신 판 요소에 바로 적는다 — 손가락이 움직일 때마다 지도 화면 전체를 다시 그리지 않게(12-11 Opus 리뷰)
  const sheetRef = useRef<HTMLElement>(null);
  const floatRowRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number; t: number; horizontal: boolean | null } | null>(null);
  const setSheetShift = (px: number) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transition = px ? "none" : "";
    el.style.transform = px ? `translateX(${px}px)` : "";
  };
  const goBack = () => {
    // 아이폰 왼쪽 끝 밀기와 같게 앞 화면으로. 앞 화면이 없으면(링크로 바로 열림) 목록으로
    if (window.history.length > 1) router.back();
    else goList();
  };
  const findTouch = (list: React.TouchList, id: number) => Array.from(list).find((t) => t.identifier === id);
  const onSheetTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    // 손가락 둘 · 왼쪽 끝(아이폰 기본 뒤로 가기 몫) · 판 위에 떠 있는 단추 줄(목록 · 크게/작게 · 내 위치)은 받지 않는다
    const onFloatRow = floatRowRef.current?.contains(e.target as Node) ?? false;
    if (swipe.current) setSheetShift(0); // 미는 중에 다른 손가락이 닿으면 판을 제자리로
    swipe.current = e.touches.length === 1 && t.clientX > SWIPE_EDGE_PX && !onFloatRow ? { id: t.identifier, x: t.clientX, y: t.clientY, t: Date.now(), horizontal: null } : null;
  };
  const onSheetTouchMove = (e: React.TouchEvent) => {
    const s = swipe.current;
    if (!s) return;
    const t = findTouch(e.touches, s.id);
    if (!t) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (s.horizontal === null && (Math.abs(dx) > SWIPE_DECIDE_PX || Math.abs(dy) > SWIPE_DECIDE_PX)) s.horizontal = isHorizontalRightSwipe(dx, dy);
    // 미는 동안 판이 손가락을 조금 따라온다(뒤로 간다는 느낌)
    if (s.horizontal) setSheetShift(Math.min(Math.max(0, dx), 160) * 0.5);
  };
  const onSheetTouchEnd = (e: React.TouchEvent) => {
    const s = swipe.current;
    if (!s) return;
    const t = findTouch(e.changedTouches, s.id);
    if (!t) return; // 다른 손가락을 뗐다
    swipe.current = null;
    setSheetShift(0);
    if (s.horizontal && isSwipeBack(t.clientX - s.x, t.clientY - s.y, Date.now() - s.t)) goBack();
  };

  /* ---------- 알림 · 내 위치 ---------- */
  const showNotice = useCallback((text: string, ms = 3000) => {
    setNotice(text);
    setTimeout(() => setNotice((v) => (v === text ? null : v)), ms);
  }, []);

  // 목록에서 온 조건 중 지도에 걸리지 않는 것(근무 형태 · 사장님 직접 · 급여)은 처음 한 번 알린다(웹 지도와 같다)
  const ignored = appMapIgnoredLabels(initialFilter.list).join(" · ");
  useEffect(() => {
    if (!maps || !ignored) return;
    const text = `${ignored} 거르기는 지도에 적용되지 않아요. 목록으로 돌아가면 다시 걸려요.`;
    try {
      if (sessionStorage.getItem(NOTICE_SEEN_KEY) === text) return;
    } catch {}
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(NOTICE_SEEN_KEY, text);
      } catch {}
      showNotice(text, 5000);
    }, 0);
    return () => clearTimeout(t);
  }, [maps, ignored, showNotice]);

  /** 내 위치로 옮기고 파란 점을 찍는다. quiet 면 실패해도 알리지 않는다(처음 열 때) */
  const locate = useCallback(
    (quiet = false) => {
      const map = mapRef.current;
      if (!maps || !map) return;
      if (!canReadDeviceLocation()) {
        if (!quiet) showNotice("이 기기에서는 위치를 쓸 수 없어요.");
        return;
      }
      // 위치기반서비스 동의가 먼저(휴대폰 허용 창보다 앞). 처음 열 때의 조용한 이동(quiet)은 동의가 없으면 하지 않는다(묻지도 않음)
      const consent = quiet ? Promise.resolve(hasLocationConsentNow()) : ensureLocationConsent();
      void consent.then((agreed) => {
        if (!agreed) {
          if (!quiet) showNotice(LOCATION_DECLINED_NOTICE);
          return;
        }
        // 앱은 네이티브 위치(허용 창 하나), 웹은 브라우저 위치 — lib/app-shell/device-location
        void readDeviceLocation({ enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 }).then((loc) => {
          if (!loc.ok) {
            if (!quiet) showNotice("위치 권한을 허용하면 내 주변 공고를 볼 수 있어요.");
            return;
          }
          const here = new maps.LatLng(loc.lat, loc.lng);
          if (myDotRef.current) myDotRef.current.ov.setPosition(here);
          else {
            const el = document.createElement("div");
            const ov = new maps.CustomOverlay({ position: here, content: el, zIndex: 0 });
            ov.setMap(map);
            myDotRef.current = { el, ov };
            setMyDot(myDotRef.current);
          }
          if (map.getLevel() > 5) map.setLevel(5);
          map.panTo(here);
          // 위치 이용사실 확인자료(좌표 없이 용도만, 하루 한 번)
          noteLocationUse("job_map");
        });
      });
    },
    [maps, showNotice],
  );

  // 동네 단서 없이 열렸고 위치 권한이 이미 있으면 내 위치로(묻는 창은 띄우지 않는다). 주소에 자리가 있으면(뒤로 옴) 그 자리를 지킨다
  useEffect(() => {
    if (!maps || !initial.isDefault || viewFromLocation()) return;
    // 앱은 네이티브 권한, 웹은 permissions API(lib/app-shell/device-location) — 묻는 창은 띄우지 않는다
    void deviceLocationPermission().then((state) => {
      if (state === "granted") locate(true);
    });
  }, [maps, initial.isDefault, locate]);

  const zoom = (d: number) => {
    const map = mapRef.current;
    if (map) map.setLevel(Math.max(1, Math.min(13, map.getLevel() + d)), { animate: true });
  };

  /* ---------- 판 손잡이 끌기(확정안 MapScreen) ---------- */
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
      if (moved <= 5 || swipe.current?.horizontal) return;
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

  /* ---------- 판에 보일 것 ---------- */
  const inArea = useMemo(() => (screenMode && visible ? passed.filter((j) => inBox(visible, j.lat, j.lng)) : []), [screenMode, visible, passed]);
  const areaTotal = screenMode ? (screenRows ? inArea.length : null) : list && list.key === listKey ? list.total : null;
  // 지도를 옮겨 새 수를 받는 동안에는 직전 수 · 공고를 그대로 둔다(제목이 "찾는 중"으로 깜빡이지 않게).
  // 같은 조건에서 받은 것일 때만 — 조건을 바꾸면 옛 조건의 수를 보이지 않고 "찾는 중"
  const sameCond = Boolean(list && list.key.slice(0, list.key.lastIndexOf("|")) === serverKey);
  const shownTotal = areaTotal ?? (!screenMode && list && sameCond ? list.total : null);
  const areaJobs = screenMode ? inArea.slice(0, limit) : list && sameCond ? list.jobs : [];
  const hasMore = screenMode ? inArea.length > limit : Boolean(list && list.key === listKey && !list.end && list.jobs.length < list.total);
  const picks = sel ? (sel.jobs ?? []) : [];
  const shown = sel ? picks : areaJobs;
  // 화면 거르기 때 네모 안 공고가 받은 수보다 많으면 그 안에서만 고른 것이다("N건+")
  const capped = Boolean(screenMode && screenRows && screenRows.total > screenRows.jobs.length);
  const anyFilter = Boolean(f.list.keyword || f.list.category.length || f.hours || f.publicOnly || f.list.beginner || f.list.closingSoon);
  // 고른 핀: 받는 중이면 서버가 센 수, 받았으면 받은 줄 수
  const title = sel
    ? `고른 자리 공고 ${sel.jobs === null ? `${n(sel.count)}건` : countText(sel.jobs.length, sel.more)}`
    : shownTotal === null
      ? "공고를 찾는 중이에요"
      : `이 근처 공고 ${countText(shownTotal, capped)}`;
  // 화면 읽기 프로그램에는 숫자가 정해졌을 때만 알린다("찾는 중"을 거듭 읽지 않게)
  const settled = sel ? sel.jobs !== null : areaTotal !== null;
  const town = appRegionLabel(f.list);

  /* ---------- 위 알약 ---------- */
  const quick: { id: string; label: string; on: boolean }[] = [
    ...APP_MAP_HOURS.map((h) => ({ id: `h:${h.id}`, label: h.label, on: f.hours === h.id })),
    { id: "p", label: "공공 일자리", on: f.publicOnly },
    // 목록에서 온 조건 중 지도에도 걸리는 것: 켜져 있을 때만 알약으로 보여 끌 수 있게(확정안 지도에는 없는 조건)
    ...(f.list.beginner ? [{ id: "beginner", label: "경력 무관", on: true }] : []),
    ...(f.list.closingSoon ? [{ id: "closing", label: "마감 임박", on: true }] : []),
    ...f.list.category.filter((c) => !MAP_CATEGORIES.some((m) => m.id === c)).map((c) => ({ id: `c:${c}`, label: appCategoryName(c, codeName), on: true })),
  ];
  const toggleQuick = (id: string) => {
    const hour = APP_MAP_HOURS.find((h) => `h:${h.id}` === id);
    if (hour) apply({ ...f, hours: f.hours === hour.id ? "" : hour.id });
    else if (id === "p") apply({ ...f, publicOnly: !f.publicOnly });
    else if (id === "beginner") apply({ ...f, list: { ...f.list, beginner: false } });
    else if (id === "closing") apply({ ...f, list: { ...f.list, closingSoon: false } });
    else if (id.startsWith("c:")) apply({ ...f, list: { ...f.list, category: f.list.category.filter((x) => x !== id.slice(2)) } });
  };

  const roundBtn = "pointer-events-auto flex size-12 items-center justify-center bg-white text-slate-800 shadow-md";

  return (
    // 아래 탭(앱 4.5rem) 위까지. lg 이상은 아래 탭이 감춰져 바닥까지
    <div ref={root} className="fixed inset-x-0 top-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[35] lg:bottom-0 mx-auto max-w-xl overflow-hidden bg-[#EEF0F2]">
      <div ref={mapEl} className="absolute inset-0" role="region" aria-label="공고 지도" />

      {loadError && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-white px-8 text-center">
          <p className="text-body-1 font-semibold text-slate-900">지도를 불러오지 못했어요</p>
          <p className="text-body-3 text-slate-600">{loadError}</p>
          <button type="button" onClick={goList} className="h-12 rounded-full bg-baro-blue px-6 text-body-2 font-semibold text-white">
            목록으로 보기
          </button>
        </div>
      )}

      {/* 판을 끝까지 올리면 위 막대 뒤가 흰 바탕(지도를 다 가린다) */}
      <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 z-10 bg-white transition-opacity duration-200", filled ? "opacity-100" : "opacity-0")} style={{ height: topH }} />

      {/* 위: 둥근 검색 막대(동네 ▾ | 검색) + 떠 있는 알약 */}
      <div ref={topRef} className="pointer-events-none absolute inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)]">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            (document.activeElement as HTMLElement | null)?.blur();
            commit(q);
          }}
          className={cn(FLOAT, "mx-4 mt-3 flex h-14 items-center rounded-full pr-1")}
        >
          {/* 동네 이름은 확정안처럼 다 보인다("수원시 영통구"가 45% 폭에서 잘렸다, 12/9). 아주 긴 이름만 70% 에서 자른다(검색 칸 자리) */}
          <button type="button" onClick={() => setTownOpen(true)} className="flex h-full max-w-[70%] shrink-0 items-center gap-0.5 pr-3 pl-5 text-body-1 font-semibold text-slate-900">
            <span className="truncate whitespace-nowrap">{town}</span>
            <ChevronDown className="size-5 shrink-0 text-slate-600" aria-hidden />
          </button>
          <span aria-hidden className="h-5 w-px shrink-0 bg-slate-200" />
          <label className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3">
            <Search className="size-5 shrink-0 text-slate-500" aria-hidden />
            <span className="sr-only">공고 검색</span>
            <input
              type="search"
              enterKeyHint="search"
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="동네 일자리 검색"
              className="h-full min-w-0 flex-1 bg-transparent text-body-1 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          {q && (
            <button type="button" aria-label="검색어 지우기" onClick={() => {
              setQ("");
              commit("");
            }} className="flex size-11 shrink-0 items-center justify-center text-slate-600">
              <X className="size-5" aria-hidden />
            </button>
          )}
        </form>
        <div className="scrollbar-hidden pointer-events-auto flex gap-2 overflow-x-auto px-4 pt-2.5 pb-3">
          {quick.map((c) => {
            const mark = QUICK_ICON[c.id];
            const Icon = c.on ? Check : mark?.Icon;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.on}
                onClick={() => toggleQuick(c.id)}
                className={cn(
                  "flex h-11 shrink-0 items-center gap-1.5 rounded-full pr-4 pl-3.5 text-body-2 whitespace-nowrap shadow-md",
                  c.on ? "bg-slate-800 font-semibold text-white" : "bg-white font-medium text-slate-800",
                )}
              >
                {Icon && <Icon className={cn("size-4 shrink-0", !c.on && mark?.color)} strokeWidth={c.on ? 2.6 : 2.2} aria-hidden />}
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <p role="status" className="absolute inset-x-6 z-40 rounded-2xl bg-slate-900/90 px-4 py-3 text-center text-body-3 font-medium text-white" style={{ bottom: sheetH + 76 }}>
          {notice}
        </p>
      )}

      <section
        aria-label="지도 안 공고"
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 flex flex-col bg-white",
          filled ? "rounded-none" : "rounded-t-[20px] shadow-[0_-6px_20px_rgba(0,0,0,0.12)]",
          dragH === null && "transition-[height,border-radius,transform] duration-200",
        )}
        ref={sheetRef}
        style={{ height: sheetH }}
        onTouchStart={onSheetTouchStart}
        onTouchMove={onSheetTouchMove}
        onTouchEnd={onSheetTouchEnd}
        onTouchCancel={() => {
          swipe.current = null;
          setSheetShift(0);
        }}
      >
        {/* 판 위에 붙어 뜨는 줄: 가운데 "목록" · 오른쪽 크게/작게 · 내 위치 */}
        <div ref={floatRowRef} className={cn("pointer-events-none absolute inset-x-0 bottom-full grid grid-cols-[1fr_auto_1fr] items-end gap-2 px-4 pb-3", snap === "full" && dragH === null && "hidden")}>
          <span />
          <div className="pointer-events-auto">
            <button type="button" onClick={goList} className="flex h-12 items-center gap-1.5 rounded-full bg-slate-800 px-5 text-body-1 font-semibold text-white shadow-lg">
              <ListIcon className="size-5" aria-hidden />
              목록
            </button>
          </div>
          <div className="flex flex-col items-end gap-2 justify-self-end">
            <div className="flex flex-col overflow-hidden rounded-xl shadow-md">
              <button type="button" aria-label="지도 크게" onClick={() => zoom(-1)} className={cn(roundBtn, "shadow-none")}>
                <Plus className="size-5" aria-hidden />
              </button>
              <span aria-hidden className="h-px bg-slate-200" />
              <button type="button" aria-label="지도 작게" onClick={() => zoom(1)} className={cn(roundBtn, "shadow-none")}>
                <Minus className="size-5" aria-hidden />
              </button>
            </div>
            <button type="button" aria-label="내 위치" onClick={() => locate()} className={cn(roundBtn, "rounded-full")}>
              <LocateFixed className="size-6" aria-hidden />
            </button>
          </div>
        </div>
        <div onPointerDown={onDown} className="relative shrink-0 cursor-grab touch-none">
          {/* 손잡이: 보이는 막대 자리(24px)는 그대로, 누르는 칸은 44px(아래 제목 줄과 겹친 곳은 제목 줄이 누름을 흘려보낸다) */}
          <button
            type="button"
            aria-label={snap === "full" ? "목록 판 내리기" : "목록 판 올리기"}
            onClick={tapHandle}
            className="absolute inset-x-0 top-0 flex h-11 items-start justify-center pt-[18px]"
          >
            <span aria-hidden className={cn("h-1.5 w-10 rounded-full bg-slate-300", filled && "invisible")} />
          </button>
          <div aria-hidden className="h-6" />
          <div className="pointer-events-none relative flex min-h-12 items-center justify-between gap-3 px-5">
            <h2 className="text-body-1 font-semibold text-slate-900">{title}</h2>
            <p className="sr-only" aria-live="polite">
              {settled ? title : ""}
            </p>
            {sel && (
              <button type="button" onClick={() => setSel(null)} className="pointer-events-auto h-11 shrink-0 text-body-2 font-medium text-slate-600">
                모두 보기
              </button>
            )}
          </div>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", filled ? "pb-24" : "pb-4")}>
          {!sel && (
            <ul aria-label="직종" className="grid grid-cols-4 gap-y-3 px-3 pt-1 pb-4">
              {MAP_CATEGORIES.map((c) => {
                const on = c.id === "all" ? f.list.category.length === 0 : f.list.category.includes(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => apply({ ...f, list: { ...f.list, category: c.id === "all" ? [] : [c.id] } })}
                      className="flex w-full flex-col items-center gap-1.5 py-1"
                    >
                      <span className={cn("flex size-13 items-center justify-center rounded-2xl", on ? "bg-baro-blue-50 ring-2 ring-baro-blue" : "bg-baro-field")}>
                        <MapCategoryIcon id={c.id} className="size-8" />
                      </span>
                      <span className={cn("text-body-3 whitespace-nowrap", on ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>{c.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {fetchError && <p className="px-5 pb-2 text-body-3 font-medium text-baro-danger">{fetchError}</p>}
          {capped && !sel && areaTotal !== 0 && (
            <p className="px-5 pb-3 text-body-3 break-keep text-slate-600">
              공고가 많아 지도 가운데에서 가까운 {n(screenRows?.jobs.length ?? 0)}건 안에서 골랐어요. 지도를 크게 하면 빠짐없이 보여요.
            </p>
          )}
          {sel && sel.jobs === null ? (
            <p className="px-5 py-8 text-center text-body-2 font-medium text-slate-600">공고를 불러오는 중이에요</p>
          ) : shown.length ? (
            <ul className="border-t border-border px-5">
              {shown.map((job, i) => (
                <li key={job.id} className={cn(i > 0 && "border-t border-border")}>
                  <MapFeedItem job={job} saved={saves.saved.has(job.id)} pop={saves.popped === job.id} onSave={() => saves.toggle(job.id)} />
                </li>
              ))}
            </ul>
          ) : shownTotal === 0 && capped && !sel ? (
            // 받은 공고(상한) 안에 맞는 것이 없을 뿐, 더 먼 곳에는 있을 수 있다
            <p className="px-5 py-8 text-center text-body-2 font-medium break-keep text-slate-600">가까운 곳에는 맞는 공고가 없어요. 지도를 크게 해 보세요.</p>
          ) : shownTotal === 0 && anyFilter && !sel ? (
            <AppJobsEmpty text="조건에 맞는 공고가 없어요" onReset={reset} />
          ) : shownTotal === 0 || (sel && picks.length === 0) ? (
            <p className="px-5 py-8 text-center text-body-2 font-medium break-keep text-slate-600">이 자리에는 공고가 없어요. 지도를 옮기거나 작게 해 보세요.</p>
          ) : null}
          {!sel && hasMore && (
            <div className="px-5">
              <button
                type="button"
                disabled={moreBusy}
                onClick={() => (screenMode ? setLimit((x) => x + PAGE) : loadMore())}
                className="mt-2 h-14 w-full rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800 disabled:text-slate-500"
              >
                {moreBusy ? "공고를 불러오는 중…" : "공고 더 보기"}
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

      {townOpen && <MapTownSheet region={f.list.region} sggs={f.list.sgg} onPick={pickTown} onClose={() => setTownOpen(false)} />}

      {/* 지도 위 핀들(카카오 겹그림 안에 React 로 그린다) */}
      {overlays.map((o) =>
        createPortal(
          <button
            type="button"
            onClick={() => onPinClick(o.pin)}
            aria-pressed={o.key === sel?.key}
            aria-label={o.pin.job ? `${o.pin.job.company}${o.pin.job.pay ? `, ${o.pin.job.pay.join(" ")}` : ""}` : `공고 ${o.pin.count}건, 눌러서 크게 보기`}
            className="block"
          >
            {o.pin.job ? (
              <MapJobPin job={o.pin.job} on={o.key === sel?.key} named={(view?.level ?? 99) <= NAME_LEVEL} />
            ) : (
              <MapClusterPin count={o.pin.count} on={o.key === sel?.key} />
            )}
          </button>,
          o.el,
          o.key,
        ),
      )}
      {myDot && createPortal(<MyLocationDot />, myDot.el)}
    </div>
  );
}
