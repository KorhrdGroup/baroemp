"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, LocateFixed, Minus, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { JOB_CATEGORY_GROUPS, jobCategoryLabel, parseJobCategories } from "@/lib/jobs/job-category-groups";
import { loadKakaoMaps, type KakaoCustomOverlay, type KakaoMap, type KakaoMaps } from "./kakao-maps";
import { cellSize, dropBlockedMapGroups, dropBlockedMapJobs, type JobMapFilter, type JobMapGroup, type JobMapJob } from "./job-map-types";
import { ClusterPin, JobPin, MyLocationDot } from "./job-map-pins";
import { JobMapSheet, SHEET_PEEK_PX } from "./job-map-sheet";
import { ensureLocationConsent, hasLocationConsentNow, LOCATION_DECLINED_NOTICE, noteLocationUse } from "@/features/location-consent/location-consent-ask";
import { canReadDeviceLocation, deviceLocationPermission, readDeviceLocation } from "@/lib/app-shell/device-location";

/*
  일자리 지도 화면(/jobs/map). 웹 · 앱(아이폰 · 안드로이드 — 앱은 사이트를 그대로 띄운다) 모두 이 화면 하나.
  지우님 확정안(12/4) C 지도를 따른다: 화면 가득 카카오맵, 위에 둥근 검색 막대와 떠 있는 칩,
  아래에서 끌어 올리는 판(지금 지도에 보이는 공고, 가까운 순), 오른쪽 아래 내 위치 · 크게/작게.

  지도를 멈출 때마다(idle) 보이는 네모를 /api/jobs/map 에 물어
  - 묶음(groups): 화면 88px 칸마다 "○건" 또는 공고 하나 핀
  - 목록(list): 지도 가운데에서 가까운 순 20건 + 네모 안 전체 건수
  를 받는다. 조건(검색어 · 직종 · 초보 · 마감 임박)과 지도 자리는 주소에 적어 두어, 공고를 보고 뒤로 와도 그대로다.
*/

export interface JobMapInitial {
  lat: number;
  lng: number;
  level: number;
  /** 주소 · 지역 단서 없이 기본 자리로 열렸으면 true — 위치 권한이 이미 있으면 내 위치로 옮긴다. */
  isDefault: boolean;
}

type Overlay = { key: string; el: HTMLElement; ov: KakaoCustomOverlay; group: JobMapGroup };

const CHIP = "flex h-10 shrink-0 items-center gap-1 rounded-full px-4 text-body-3 whitespace-nowrap shadow-md";

function filterQuery(filter: JobMapFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (filter.keyword) p.set("keyword", filter.keyword);
  if (filter.category) p.set("category", filter.category);
  if (filter.beginner === "1") p.set("beginner", "1");
  if (filter.closingSoon === "1") p.set("closingSoon", "1");
  return p;
}

/**
 * 지금 주소에 적힌 지도 자리(lat · lng · level). 공고를 보고 뒤로 오면 Next 가 처음 받은 값(initial)으로 다시 그릴 수 있어,
 * 지도를 만들 때는 주소에 적힌 마지막 자리를 먼저 쓴다.
 */
function viewFromLocation(): { lat: number; lng: number; level: number } | null {
  const p = new URLSearchParams(window.location.search);
  const lat = Number(p.get("lat"));
  const lng = Number(p.get("lng"));
  const level = Number(p.get("level"));
  if (!p.get("lat") || !p.get("lng") || !(lat > 32 && lat < 39.5 && lng > 123.5 && lng < 132.5)) return null;
  return { lat, lng, level: Number.isInteger(level) && level >= 1 && level <= 13 ? level : 6 };
}

/**
 * 지도가 주소에 적어 둔 조건. 지도가 한 번이라도 자리를 적었으면(lat 이 있으면) 주소가 지금 조건이다 —
 * 공고를 보고 뒤로 오면 Next 가 처음 받은 값(initialFilter)으로 다시 그리므로, 지도에서 바꾼 조건을 주소에서 되찾는다.
 */
function filterFromLocation(): JobMapFilter | null {
  const p = new URLSearchParams(window.location.search);
  if (!p.get("lat")) return null;
  return {
    keyword: p.get("keyword")?.slice(0, 50) || undefined,
    category: p.get("category")?.slice(0, 200) || undefined,
    beginner: p.get("beginner") === "1" ? "1" : undefined,
    closingSoon: p.get("closingSoon") === "1" ? "1" : undefined,
  };
}

const NOTICE_SEEN_KEY = "jobMapNoticeSeen";

const sameFilter = (a: JobMapFilter, b: JobMapFilter) =>
  (a.keyword ?? "") === (b.keyword ?? "") &&
  (a.category ?? "") === (b.category ?? "") &&
  (a.beginner ?? "") === (b.beginner ?? "") &&
  (a.closingSoon ?? "") === (b.closingSoon ?? "");

export function JobMapScreen({
  initial,
  initialFilter,
  listExtra,
  fromList,
  categoryNames,
  initialNotice,
  blockedBusinessIds,
}: {
  initial: JobMapInitial;
  initialFilter: JobMapFilter;
  /** "목록"으로 돌아갈 때 함께 붙일, 지도에 걸리지 않는 목록 조건(지역 · 시군구 · 급여). */
  listExtra: Record<string, string>;
  /** 일자리 목록의 "지도" 단추로 들어왔는지 — 그렇고 조건을 안 바꿨으면 "목록"은 뒤로 가기(보던 자리 그대로). */
  fromList: boolean;
  /** 칩 목록에 없는 직종 코드(직업진단의 6자리)의 이름. */
  categoryNames: Record<string, string>;
  /** 처음 열 때 한 번 띄울 알림(예: 급여 조건은 지도에 안 걸림). 같은 탭에서는 한 번만. */
  initialNotice?: string;
  /** 회원이 "이 사장님 공고 안 보기"로 차단한 사업자 id(설계 4-2). 지도 응답은 공용 캐시라 화면에서 뺀다 */
  blockedBusinessIds?: string[];
}) {
  const [blocked] = useState<ReadonlySet<string>>(() => new Set(blockedBusinessIds ?? []));
  const router = useRouter();
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KakaoMap | null>(null);
  const [maps, setMaps] = useState<KakaoMaps | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filter, setFilter] = useState<JobMapFilter>(initialFilter);
  const [query, setQuery] = useState(initialFilter.keyword ?? "");
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const overlaysRef = useRef<Overlay[]>([]);
  const [jobs, setJobs] = useState<JobMapJob[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<JobMapJob | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [myDot, setMyDot] = useState<{ el: HTMLElement; ov: KakaoCustomOverlay } | null>(null);
  const myDotRef = useRef<{ el: HTMLElement; ov: KakaoCustomOverlay } | null>(null);

  /** 지금 보이는 네모 · 목록 기준점 · 다음 쪽 위치 — 더 보기에 쓴다. */
  const viewRef = useRef<{ bbox: string; center: string; offset: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 지도 화면이 떠 있는 동안 뒤 페이지가 같이 스크롤되지 않게.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // 1) 카카오맵 불러와 지도 만들기
  useEffect(() => {
    let cancelled = false;
    loadKakaoMaps()
      .then((m) => {
        if (cancelled || !mapEl.current) return;
        const start = viewFromLocation() ?? { lat: initial.lat, lng: initial.lng, level: initial.level };
        const map = new m.Map(mapEl.current, { center: new m.LatLng(start.lat, start.lng), level: start.level });
        map.setMaxLevel(13);
        mapRef.current = map;
        // 뒤로 와서 다시 그려졌으면 지도에서 바꿨던 조건을 주소에서 되찾는다(같은 묶음으로 그려져 첫 조회부터 맞는 조건).
        const fromUrl = filterFromLocation();
        if (fromUrl) {
          setFilter(fromUrl);
          setQuery(fromUrl.keyword ?? "");
        }
        setMaps(m);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "지도를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [initial.lat, initial.lng, initial.level]);

  // 화면 크기가 바뀌면(가로 돌리기 등) 지도 크기도 다시 잡는다.
  useEffect(() => {
    const onResize = () => mapRef.current?.relayout();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /** 받은 묶음을 지도 위 겹그림(CustomOverlay)으로 바꿔 단다. 그림 안은 React 가 포털로 그린다. */
  const drawGroups = useCallback(
    (groups: JobMapGroup[]) => {
      const map = mapRef.current;
      if (!maps || !map) return;
      overlaysRef.current.forEach((o) => o.ov.setMap(null));
      const next = groups.map((g) => {
        const el = document.createElement("div");
        const single = g.count === 1 && g.job;
        const ov = new maps.CustomOverlay({
          position: new maps.LatLng(g.lat, g.lng),
          content: el,
          // 공고 핀은 동그라미 아래 끝이 그 자리, 묶음은 가운데가 그 자리.
          yAnchor: single ? 1 : 0.5,
          zIndex: single ? 2 : 1,
          clickable: true,
        });
        ov.setMap(map);
        return { key: single ? g.job!.id : `${g.lat},${g.lng},${g.count}`, el, ov, group: g };
      });
      overlaysRef.current = next;
      setOverlays(next);
    },
    [maps],
  );

  /** 지금 보이는 네모를 묻는다. offset 이 있으면 목록 다음 쪽만. */
  const fetchView = useCallback(
    async (opts: { offset?: number; center?: { lat: number; lng: number } } = {}) => {
      const map = mapRef.current;
      const el = mapEl.current;
      if (!map || !el) return;
      const offset = opts.offset ?? 0;
      let bbox: string;
      let center: string;
      const params = filterQuery(filter);
      if (offset > 0 && viewRef.current) {
        bbox = viewRef.current.bbox;
        center = viewRef.current.center;
        params.set("parts", "list");
      } else {
        const b = map.getBounds();
        const sw = b.getSouthWest();
        const ne = b.getNorthEast();
        const c = opts.center ?? { lat: map.getCenter().getLat(), lng: map.getCenter().getLng() };
        bbox = [sw.getLng(), sw.getLat(), ne.getLng(), ne.getLat()].map((v) => v.toFixed(5)).join(",");
        center = `${c.lng.toFixed(5)},${c.lat.toFixed(5)}`;
        params.set("cell", cellSize(ne.getLng() - sw.getLng(), el.clientWidth).toFixed(6));
        params.set("parts", opts.center ? "list" : "groups,list");
      }
      params.set("bbox", bbox);
      params.set("center", center);
      params.set("offset", String(offset));

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setFetchError(null);
      try {
        const res = await fetch(`/api/jobs/map?${params}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { groups?: JobMapGroup[]; jobs?: JobMapJob[]; total?: number; pageSize?: number };
        if (data.groups) drawGroups(dropBlockedMapGroups(data.groups, blocked));
        const received = data.jobs ?? [];
        const page = dropBlockedMapJobs(received, blocked);
        const size = data.pageSize ?? 20;
        if (offset > 0) {
          setJobs((prev) => [...prev, ...page]);
        } else {
          setJobs(page);
          setTotal(Math.max(0, (data.total ?? 0) - (received.length - page.length)));
        }
        const knownTotal = offset > 0 ? null : (data.total ?? 0);
        // 더 보기 · 다음 쪽 위치는 서버가 준 줄 수(뺀 것 포함)로 센다.
        setHasMore(received.length === size && (knownTotal === null || offset + received.length < knownTotal));
        viewRef.current = { bbox, center, offset: offset + received.length };
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setFetchError("공고를 불러오지 못했어요. 잠시 뒤 다시 움직여 보세요.");
      } finally {
        if (abortRef.current === ctrl) setLoading(false);
      }
    },
    [filter, drawGroups, blocked],
  );

  // 2) 지도를 멈출 때마다(끌기 · 확대 끝) 다시 묻고, 지금 자리 · 조건을 주소에 적는다.
  useEffect(() => {
    const map = mapRef.current;
    if (!maps || !map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onIdle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void fetchView();
        const c = map.getCenter();
        // 지도에 안 걸리는 목록 조건(지역 · 급여)도 남겨 둔다 — 새로 읽혀도 "목록"으로 돌아갈 때 되살리게.
        const p = new URLSearchParams(listExtra);
        filterQuery(filter).forEach((v, k) => p.set(k, v));
        p.set("lat", c.getLat().toFixed(5));
        p.set("lng", c.getLng().toFixed(5));
        p.set("level", String(map.getLevel()));
        // state 를 null 로 넘겨야 Next 라우터도 바뀐 주소를 안다(Next 가 자기 표시를 붙여 준다).
        window.history.replaceState(null, "", `/jobs/map?${p}`);
      }, 200);
    };
    maps.event.addListener(map, "idle", onIdle);
    onIdle();
    return () => {
      clearTimeout(timer);
      maps.event.removeListener(map, "idle", onIdle);
    };
  }, [maps, fetchView, filter, listExtra]);

  const showNotice = useCallback((text: string, ms = 3000) => {
    setNotice(text);
    setTimeout(() => setNotice((n) => (n === text ? null : n)), ms);
  }, []);

  // 처음 알림은 지도가 뜬 뒤 한 번만(공고를 보고 돌아올 때마다 다시 뜨지 않게 이 탭에 표시해 둔다).
  useEffect(() => {
    if (!maps || !initialNotice) return;
    try {
      if (sessionStorage.getItem(NOTICE_SEEN_KEY) === initialNotice) return;
    } catch {
      // 저장소를 못 쓰는 브라우저면 그냥 띄운다.
    }
    // 실제로 띄우는 순간에 "봤음"을 적는다(개발 모드의 effect 두 번 실행에도 한 번은 뜨게).
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(NOTICE_SEEN_KEY, initialNotice);
      } catch {}
      showNotice(initialNotice, 5000);
    }, 0);
    return () => clearTimeout(t);
  }, [maps, initialNotice, showNotice]);

  /** 내 위치로 옮기고 파란 점을 찍는다. quiet 면 실패해도 알리지 않는다(처음 열 때). */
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
          if (myDotRef.current) {
            myDotRef.current.ov.setPosition(here);
          } else {
            const el = document.createElement("div");
            const ov = new maps.CustomOverlay({ position: here, content: el, zIndex: 3 });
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

  // 3) 지역 단서 없이 열렸고 위치 권한이 이미 있으면 내 위치로(묻는 창은 띄우지 않는다).
  useEffect(() => {
    if (!maps || !initial.isDefault) return;
    // 주소에 자리가 적혀 있으면(공고를 보고 뒤로 온 경우) 그 자리를 지킨다 — 내 위치로 튀지 않게.
    if (viewFromLocation()) return;
    // 앱은 네이티브 권한, 웹은 permissions API(lib/app-shell/device-location) — 묻는 창은 띄우지 않는다
    void deviceLocationPermission().then((state) => {
      if (state === "granted") locate(true);
    });
  }, [maps, initial.isDefault, locate]);

  const zoom = (d: number) => {
    const map = mapRef.current;
    if (map) map.setLevel(Math.max(1, Math.min(13, map.getLevel() + d)), { animate: true });
  };

  const onGroupClick = (g: JobMapGroup) => {
    const map = mapRef.current;
    if (!maps || !map) return;
    if (g.count === 1 && g.job) {
      setSelected(g.job);
      setExpanded(false);
      return;
    }
    setSelected(null);
    const at = new maps.LatLng(g.lat, g.lng);
    if (map.getLevel() > 2) {
      map.setLevel(Math.max(1, map.getLevel() - 2), { anchor: at, animate: true });
    } else {
      // 가장 가까이에서도 한 자리에 여러 건(같은 건물) — 그 자리 공고를 목록으로.
      setExpanded(true);
      void fetchView({ center: { lat: g.lat, lng: g.lng } });
    }
  };

  const toggleCategory = (key: string) => {
    const now = parseJobCategories(filter.category);
    const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
    setSelected(null);
    setFilter((f) => ({ ...f, category: next.length ? next.join(",") : undefined }));
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSelected(null);
    setFilter((f) => ({ ...f, keyword: query.trim() || undefined }));
  };

  /** 지금 지도 조건(검색어 · 직종 · 초보 · 마감 임박) + 지도에 안 걸리는 목록 조건으로 된 목록 주소. */
  const listHref = () => {
    const p = new URLSearchParams(listExtra);
    filterQuery(filter).forEach((v, k) => p.set(k, v));
    return `/jobs${p.size ? `?${p}` : ""}`;
  };

  const goList = () => {
    // 목록에서 왔고 조건을 그대로 두었으면 뒤로(목록이 보던 자리 그대로). 아니면 지금 조건의 목록으로 간다 —
    // 검색으로 바로 들어온 사람이 사이트 밖으로 나가거나, 지도에서 바꾼 조건을 잃지 않게.
    if (fromList && sameFilter(filter, initialFilter) && window.history.length > 1) router.back();
    else router.push(listHref());
  };

  const cats = parseJobCategories(filter.category);
  // 직업진단에서 넘어온 6자리 직종 코드처럼 칩 목록에 없는 직종도 칩으로 보여 줘야 끌 수 있다.
  // 처음 받은 코드는 꺼도 칩을 남겨 다시 켤 수 있게 한다.
  const knownKeys = new Set(JOB_CATEGORY_GROUPS.map((g) => g.key));
  const extraCats = [...new Set([...parseJobCategories(initialFilter.category), ...cats])].filter((k) => !knownKeys.has(k));
  const controlsBottom = `calc(${SHEET_PEEK_PX + 12}px + env(safe-area-inset-bottom))`;

  return (
    <div className="draft3-theme fixed inset-0 z-50 overflow-hidden bg-slate-100">
      <div ref={mapEl} className="absolute inset-0" aria-label="일자리 지도" />

      {loadError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-white px-8 text-center">
          <p className="text-body-1 font-semibold text-slate-900">지도를 불러오지 못했어요</p>
          <p className="text-body-3 text-slate-600">{loadError}</p>
          <button type="button" onClick={goList} className="h-12 rounded-full bg-baro-blue px-6 text-body-2 font-semibold text-white">
            목록으로 보기
          </button>
        </div>
      )}

      {/* 위: 둥근 검색 막대(‹ 목록 | 검색) + 떠 있는 칩 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)]">
        <form
          onSubmit={submitSearch}
          className="pointer-events-auto mx-4 mt-3 flex h-14 items-center rounded-full md:w-[400px] bg-white pr-1 shadow-[0_2px_10px_rgba(0,0,0,0.14)]"
        >
          <button type="button" onClick={goList} aria-label="목록으로" className="flex h-full shrink-0 items-center pr-2 pl-3 text-slate-900">
            <ChevronLeft className="size-6" aria-hidden />
            <span className="text-body-2 font-semibold">목록</span>
          </button>
          <span aria-hidden className="h-5 w-px shrink-0 bg-slate-200" />
          <label className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3">
            <Search className="size-5 shrink-0 text-slate-500" aria-hidden />
            <span className="sr-only">공고 검색</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              enterKeyHint="search"
              placeholder="직업 · 회사 이름 검색"
              className="h-full min-w-0 flex-1 bg-transparent text-body-2 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none"
            />
          </label>
          {query && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => {
                setQuery("");
                setFilter((f) => ({ ...f, keyword: undefined }));
              }}
              className="flex size-11 shrink-0 items-center justify-center text-slate-600"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </form>
        <div className="scrollbar-hidden pointer-events-auto flex gap-2 overflow-x-auto px-4 pt-2.5 pb-3">
          {[
            { id: "beginner", label: "초보 가능", on: filter.beginner === "1", toggle: () => setFilter((f) => ({ ...f, beginner: f.beginner === "1" ? undefined : "1" })) },
            { id: "closing", label: "마감 임박", on: filter.closingSoon === "1", toggle: () => setFilter((f) => ({ ...f, closingSoon: f.closingSoon === "1" ? undefined : "1" })) },
            ...extraCats.map((k) => ({ id: k, label: categoryNames[k] ?? jobCategoryLabel(k, "진단 추천 직종"), on: cats.includes(k), toggle: () => toggleCategory(k) })),
            ...JOB_CATEGORY_GROUPS.map((g) => ({ id: g.key, label: g.label, on: cats.includes(g.key), toggle: () => toggleCategory(g.key) })),
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.on}
              onClick={() => {
                setSelected(null);
                c.toggle();
              }}
              className={cn(CHIP, c.on ? "bg-slate-800 font-semibold text-white" : "bg-white font-medium text-slate-800")}
            >
              {c.on && <Check className="size-4" strokeWidth={2.6} aria-hidden />}
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* 오른쪽 아래: 내 위치 · 크게/작게 (아래 판 위) */}
      <div className="absolute right-4 z-10 flex flex-col items-end gap-2" style={{ bottom: controlsBottom }}>
        <div className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-md">
          <button type="button" onClick={() => zoom(-1)} aria-label="크게 보기" className="flex size-11 items-center justify-center text-slate-800">
            <Plus className="size-5" aria-hidden />
          </button>
          <span aria-hidden className="mx-2 h-px bg-slate-200" />
          <button type="button" onClick={() => zoom(1)} aria-label="작게 보기" className="flex size-11 items-center justify-center text-slate-800">
            <Minus className="size-5" aria-hidden />
          </button>
        </div>
        <button type="button" onClick={() => locate()} aria-label="내 위치" className="flex size-11 items-center justify-center rounded-full bg-white text-baro-blue shadow-md">
          <LocateFixed className="size-5" aria-hidden />
        </button>
      </div>

      {notice && (
        <p
          role="status"
          className="absolute inset-x-6 z-30 rounded-2xl bg-slate-900/90 px-4 py-3 text-center text-body-3 font-medium text-white"
          style={{ bottom: `calc(${SHEET_PEEK_PX + 70}px + env(safe-area-inset-bottom))` }}
        >
          {notice}
        </p>
      )}

      <JobMapSheet
        expanded={expanded}
        onExpandedChange={setExpanded}
        total={total}
        jobs={jobs}
        loading={loading}
        hasMore={hasMore}
        onMore={() => void fetchView({ offset: viewRef.current?.offset ?? 0 })}
        selected={selected}
        onCloseSelected={() => setSelected(null)}
        error={fetchError}
      />

      {/* 지도 위 핀들(카카오 겹그림 안에 React 로 그린다) */}
      {overlays.map((o) =>
        createPortal(
          <button
            type="button"
            onClick={() => onGroupClick(o.group)}
            aria-label={o.group.job && o.group.count === 1 ? `${o.group.job.companyName} ${o.group.job.title}` : `공고 ${o.group.count}건, 크게 보기`}
            className="block"
          >
            {o.group.count === 1 && o.group.job ? (
              <JobPin job={o.group.job} selected={selected?.id === o.group.job.id} />
            ) : (
              <ClusterPin count={o.group.count} />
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
