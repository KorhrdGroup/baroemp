"use client";

import { Fragment, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Map as MapIcon, Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  APP_JOB_SORTS,
  APP_JOBS_MAX_PAGE,
  appJobsHasMore,
  appJobsHref,
  appJobsSearch,
  appJobsSummary,
  assessCardIndex,
  cleanAppJobsKeyword,
  clearedAppJobsFilter,
  isShowingAssessTop,
  pickAssessTop,
  type AppAssessTop,
  type AppJobsRelax,
  type AppJobSort,
  type AppJobsFilter,
} from "@/lib/app-shell/app-jobs-view";
import { nearRadiusLabel } from "@/lib/app-shell/app-jobs-near";
import type { Region } from "@/types";
import { AppArt } from "./app-art";
import { useSavedJobs } from "./app-home-parts";
import type { AppJobRow, AppNearInfo } from "./app-jobs-data";
import { askHere as askDeviceHere, HERE_DECLINED_NOTICE, HERE_FAIL_NOTICE, HERE_NOTICE, readHere } from "./app-jobs-here";
import {
  AppAssessCard,
  AppJobCard,
  AppJobsEmpty,
  AppJobsFilterSheet,
  AppJobsMore,
  AppJobsSearchField,
  AppToTop,
} from "./app-jobs-parts";

/*
  앱 일자리 목록 — 확정안(draft/app-home lists.tsx ListFinal = ListB v="final", 12/9 5차). (site)/jobs/page.tsx 가 앱 요청일 때만 그린다.
  머리(일자리 · 돋보기, 검색 칸은 부드럽게 펼침) → 큰 카드(내 조건 · 맞는 공고 N건 · 가방 그림 · 조건 바꾸기 · 지도로 보기)
  → 정렬 칸(흰 바탕이 미끄러짐) → 공고 카드(3번째 뒤 직업진단 카드) → 공고 더 보기 → 맨 위로.
  - 조건은 주소 쿼리에 적는다(router.replace). 서버가 그 주소로 첫 쪽을 다시 읽어 주고, 공고를 보고 뒤로 와도 조건이 그대로다.
    바뀌는 동안은 고른 값(정렬 칸 · 내 조건)을 먼저 보이고(useOptimistic) 목록은 옅게 둔다.
  - 검색어는 글자마다 주소를 거치면 한글 조합이 깨져, 칸 값을 따로 두고 잠깐 멈추면(또는 엔터) 주소에 적는다(확정안과 같은 까닭).
  - 더 보기는 주소에 본 쪽 수(n)를 적고(router.replace, scroll:false) 서버가 앞에서부터 n 쪽을 한 번에 다시 그린다.
    그래서 공고 상세를 보고 뒤로 오면 Next 가 그 주소의 화면(늘린 목록)을 되살리고, 브라우저가 스크롤 자리를 되찾는다.
    조건이 바뀌면 n 은 지운다(1쪽부터). 불러오는 중 표시는 그 조건(주소 열쇠)에만 붙는다.
  - 찜(별)은 앱 홈과 같은 useSavedJobs: 회원은 바로 저장, 손님은 로그인 시트.
  - 지도는 기존 /jobs/map 으로 링크만(같은 조건). 아래 탭은 레이아웃의 앱 아래 탭 그대로.
  - "가까운"(확정안 B_SORTS near): 휴대폰 지금 위치로 잰다. 이 기기에 받아 둔 위치(쿠키, app-jobs-here.ts)가 있으면 바로,
    없으면 휴대폰에 묻는다. 거절 · 실패면 정렬은 그대로 두고 알림 한 줄. 위치는 주소에 넣지 않는다(쿠키만).
    주소가 sort=near 인데 서버에 위치가 없으면(쿠키가 지남) 서버는 추천순으로 그리고 askHere 를 주어 여기서 다시 묻는다.
*/

const n = (v: number) => v.toLocaleString("ko-KR");
/** 검색 칸에서 손을 멈춘 뒤 주소에 적기까지 */
const SEARCH_DELAY_MS = 450;
/** 알림 한 줄이 떠 있는 시간 */
const NOTICE_MS = 3000;

/** 0건일 때: 조건 하나를 풀면 있는 건수(많은 차례, 셋까지)와 맨 앞 것으로 찾은 공고 몇 건(12/11 피드백, app-jobs.tsx loadRelax) */
export interface AppJobsRelaxView {
  options: (AppJobsRelax & { count: number })[];
  rows: AppJobRow[];
}

export interface AppJobsScreenProps {
  filter: AppJobsFilter;
  defaultRegion: Region | null;
  rows: AppJobRow[];
  total: number;
  /** "가까운" 정렬일 때만: 반경 안 공고 수와 반경(더 보기 · 목록 끝 말). 다른 정렬은 null */
  near: AppNearInfo | null;
  /** 조건에 맞는 공고가 0건일 때만: 조건 하나 풀기 안내. 풀어도 없으면 null */
  relax?: AppJobsRelaxView | null;
  /** 주소는 "가까운"인데 서버에 위치가 없어 추천순으로 그렸다 — 화면이 위치를 다시 묻는다 */
  askHere: boolean;
  /** 더 보기로 본 쪽 수(주소 n). rows 는 앞에서부터 이만큼 */
  pages: number;
  viewerId: string | null;
  savedIds: string[];
  /** 직업진단 카드: "none" = 진단 전(진단 받기), 맨 위 추천 직업, null = 카드 없음 */
  assess: AppAssessTop | "none" | null;
  /** 직업진단을 안 한 회원이 끝내면 받는 교육포인트(카드에 적는다). 없으면 null */
  assessReward?: { amount: number; verified: boolean } | null;
  /** 직업진단에서 온 직종 코드의 이름 */
  codeName?: string;
  mapHref: string;
}

export function AppJobsScreen(props: AppJobsScreenProps) {
  const { filter, defaultRegion, rows, total, near, relax = null, askHere, pages, viewerId, savedIds, assess, assessReward = null, codeName, mapHref } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // 고른 조건을 서버 답보다 먼저 보인다(정렬 칸 · 내 조건). 답이 오면 서버 값으로 돌아간다
  const [shown, setShown] = useOptimistic(filter);
  const latest = useRef(shown);
  useEffect(() => {
    latest.current = shown;
  });

  const go = (next: AppJobsFilter) => {
    startTransition(() => {
      setShown(next);
      const href = appJobsHref(next, defaultRegion);
      // 주소가 그대로면(위치를 막 받아 같은 sort=near 주소를 다시 그릴 때) 다시 불러오기만 한다
      if (href === `${location.pathname}${location.search}`) router.refresh();
      else router.replace(href, { scroll: false });
    });
  };

  /* ---------- 알림 한 줄 ---------- */
  const [notice, setNotice] = useState<{ text: string; n: number } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  const showNotice = (text: string) => setNotice((v) => ({ text, n: (v?.n ?? 0) + 1 }));

  /* ---------- 가까운 순: 위치 ---------- */
  const [locating, setLocating] = useState(false);
  const locatingRef = useRef(false);
  // 위치 답은 10초까지 걸린다. 그 사이 다른 화면으로 갔으면(언마운트) 주소를 바꾸지 않는다 — 상세에서 목록으로 끌려오지 않게
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** 휴대폰에 위치를 묻고, 받으면 가까운 순으로. 못 받으면 알림 한 줄과 함께 onFail */
  const locateThenNear = (onFail?: () => void) => {
    if (locatingRef.current) return;
    locatingRef.current = true;
    setLocating(true);
    // 물을 때의 조건. 답이 오기 전에 다른 정렬 · 조건을 골랐으면 그 선택을 덮어쓰지 않는다
    // (값으로 비교한다 — 화면이 새로 그려지면 같은 조건도 새 객체가 된다)
    const asked = appJobsHref(latest.current, defaultRegion);
    void askDeviceHere().then((r) => {
      locatingRef.current = false;
      if (!mounted.current) return;
      setLocating(false);
      if (appJobsHref(latest.current, defaultRegion) !== asked) return;
      if (r === "ok") {
        go({ ...latest.current, sort: "near" });
        return;
      }
      showNotice(r === "declined" ? HERE_DECLINED_NOTICE : r === "denied" ? HERE_NOTICE : HERE_FAIL_NOTICE);
      onFail?.();
    });
  };
  const pickSort = (id: AppJobSort) => {
    if (id === shown.sort) return;
    if (id !== "near" || readHere()) go({ ...latest.current, sort: id });
    else locateThenNear();
  };
  // 주소는 "가까운"인데 서버에 위치가 없었다(쿠키가 지남): 다시 묻고, 못 받으면 주소에서 sort=near 를 지운다(추천순 그대로)
  const askedFor = useRef<boolean>(false);
  useEffect(() => {
    if (!askHere) {
      askedFor.current = false;
      return;
    }
    if (askedFor.current) return;
    askedFor.current = true;
    locateThenNear(() => go({ ...latest.current, sort: "recommended" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- askHere 가 켜질 때 한 번만 묻는다
  }, [askHere]);

  /* ---------- 검색 ---------- */
  const [searching, setSearching] = useState(Boolean(filter.keyword));
  const [q, setQ] = useState(filter.keyword);
  // 마지막으로 이 칸이 주소에 적은 검색어. 서버가 그 값으로 돌아오면 칸을 건드리지 않는다(그 사이 더 친 글자가 지워지지 않게)
  const [sentQ, setSentQ] = useState(filter.keyword);
  const [seenQ, setSeenQ] = useState(filter.keyword);
  if (seenQ !== filter.keyword) {
    setSeenQ(filter.keyword);
    if (filter.keyword !== sentQ) {
      setQ(filter.keyword);
      setSentQ(filter.keyword);
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const t = timer;
    return () => clearTimeout(t.current);
  }, []);
  /** 칸의 검색어를 주소에 적는다. 바뀐 게 있으면 그 조건을 돌려준다(없으면 지금 조건) */
  const commit = (text: string): AppJobsFilter => {
    clearTimeout(timer.current);
    // 서버(resolveAppJobsFilter)와 같은 다듬기 — 서버가 돌려준 검색어가 칸의 값과 어긋나 칸이 바뀌지 않게
    const keyword = cleanAppJobsKeyword(text);
    if (keyword === latest.current.keyword) return latest.current;
    const next = { ...latest.current, keyword };
    setSentQ(keyword);
    go(next);
    return next;
  };
  const search = (text: string) => {
    setQ(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(text), SEARCH_DELAY_MS);
  };

  const reset = () => {
    clearTimeout(timer.current);
    setQ("");
    setSentQ("");
    go(clearedAppJobsFilter(latest.current, defaultRegion, false));
  };

  /* ---------- 더 보기 ---------- */
  // 서버가 그린 조건의 열쇠(n 은 들어가지 않는다)
  const key = appJobsSearch(filter, defaultRegion);
  const [morePending, startMore] = useTransition();
  // 어느 조건에서 더 보기를 눌렀는지. 그 사이 조건을 바꾸면 새 조건의 단추는 잠그지 않는다
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const loadingMore = morePending && moreFor === key;
  const list = rows;
  // "가까운"은 반경 안 공고까지만 늘린다(좌표 없는 공고 · 반경 밖은 이 정렬에 없다)
  const hasMore = appJobsHasMore(rows.length, near ? near.count : total, pages);
  /* 목록 끝 말: 끝 쪽까지 봤는데 남았으면 "조건을 좁혀", 가까운 순이 반경에서 끝났는데 큰 카드 건수보다 적으면 어디까지 보였는지 */
  const endNote =
    hasMore || list.length === 0
      ? null
      : near
        ? list.length < near.count
          ? "더 보려면 조건을 좁혀 보세요"
          : near.far
            ? null
            : list.length < total
            ? `여기서 ${nearRadiusLabel(near.radiusKm)} 안 공고까지 보여 드렸어요`
            : null
        : pages >= APP_JOBS_MAX_PAGE && list.length < total
          ? "더 보려면 조건을 좁혀 보세요"
          : null;
  const loadMore = () => {
    // 조건을 바꾸는 중이면 옛 조건의 더 보기가 새 조건 이동을 덮지 않게 누르지 않는다
    if (loadingMore || pending) return;
    setMoreFor(key);
    startMore(() => {
      router.replace(appJobsHref(filter, defaultRegion, pages + 1), { scroll: false });
    });
  };

  /* ---------- 직업진단 카드(확정안 AssessCard) ---------- */
  const pickAssess = (top: AppAssessTop) => {
    clearTimeout(timer.current);
    const next = pickAssessTop(top, latest.current);
    setQ(next.keyword);
    setSentQ(next.keyword);
    // 검색어로 좁히면 검색 칸을 열어 무엇으로 찾았는지 보인다
    if (next.keyword) setSearching(true);
    go(next);
  };

  const saves = useSavedJobs(viewerId, savedIds);
  /*
    조건 판은 연 순간의 조건으로 시작한다. 검색 칸에서 기다리던(0.45초) 검색어는 판을 열 때 바로 걸어,
    판의 건수가 옛 검색어 기준이 되지 않게 한다. 서버가 그린 조건과 다르면(바꾸는 중) 지금 건수를 모르니 판이 센다.
  */
  const [sheetFrom, setSheetFrom] = useState<AppJobsFilter | null>(null);
  const openFilter = () => setSheetFrom(commit(q));
  const summary = appJobsSummary(shown, codeName);
  const sortIndex = APP_JOB_SORTS.findIndex((o) => o.id === shown.sort);
  // 진단 전이면 카드를 목록 맨 위에 둔다(12/10 피드백: 공고를 보러 들어온 그때 진단을 권한다). 진단한 사람은 확정안대로 3번째 공고 뒤
  const assessFirst = assess === "none";
  const assessAt = assess && !assessFirst ? assessCardIndex(list.length) : -1;

  return (
    // ah-tight: 큰 글씨일 때 여백을 줄인다(globals.css, 확정안 lists.tsx 12/8 — 공고 카드 안 24→20px)
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      {/* 앱 위쪽 줄은 일자리 탭에서 상태바 자리만 비운다. 이 머리가 그 자리를 같은 색으로 덮는다(앱 마이 머리와 같은 방식) */}
      <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between pr-2 pl-5">
          <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">일자리</h1>
          <button
            type="button"
            aria-label="공고 검색"
            aria-expanded={searching}
            onClick={() => setSearching((x) => !x)}
            className="flex size-12 items-center justify-center text-slate-800"
          >
            {searching ? <X className="size-6" aria-hidden /> : <Search className="size-6" aria-hidden />}
          </button>
        </div>
        {/* 확정안(12/7): 검색 칸이 툭 튀어나오지 않게, 높이를 0 → 제 높이로 부드럽게 펼치고 접는다 */}
        <div
          inert={!searching}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
            searching ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="px-5 pt-1 pb-3">
              <AppJobsSearchField value={q} onChange={search} onSubmit={() => commit(q)} className="bg-white" />
            </div>
          </div>
        </div>
      </header>
      <div className="px-5">
        {/* 확정안(12/7): 큰 카드. 내 조건(파란 작은 글씨) · 맞는 공고 건수 · 3D 가방 · 조건 바꾸기 · 지도로 보기 */}
        <section className="rounded-card bg-white p-6">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              {/* 조건 사이 "·"는 각 조건 앞에 그리고, 줄을 바꾸면 줄 첫 조건의 "·"는 왼쪽 밖으로 밀려 잘리게 한다(줄 끝에 "·"가 매달리지 않게) */}
              <p className="overflow-hidden text-body-3 font-semibold break-keep text-baro-blue-600">
                <span className="-ml-3 flex flex-wrap">
                  {summary.map((t) => (
                    <span key={t} className="relative pl-3 whitespace-nowrap before:absolute before:left-0 before:w-3 before:text-center before:content-['·']">
                      {t}
                    </span>
                  ))}
                </span>
              </p>
              <h2 className="mt-1 text-title-3 leading-[1.35] font-bold tracking-[-0.02em] text-slate-900" aria-live="polite">
                {total ? (
                  <>
                    맞는 공고가
                    <br />
                    {n(total)}건 있어요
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
            <AppArt name="briefcase" priority className="size-20 shrink-0" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={openFilter}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-baro-field text-body-2 font-semibold text-slate-800"
            >
              <SlidersHorizontal className="size-4" aria-hidden />
              조건 바꾸기
            </button>
            <Link
              href={mapHref}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-baro-field text-body-2 font-semibold text-slate-800"
            >
              <MapIcon className="size-4" aria-hidden />
              지도로 보기
            </Link>
          </div>
        </section>
        <div role="group" aria-label="정렬" className="relative mt-3 grid grid-cols-4 rounded-xl bg-slate-200/70 p-1">
          {/* 확정안(12/7): 흰 바탕 하나가 고른 칸으로 좌우로 미끄러진다 */}
          {sortIndex >= 0 && (
            <span
              aria-hidden
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(${sortIndex * 100}%)` }}
            />
          )}
          {APP_JOB_SORTS.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.id === shown.sort}
              aria-busy={o.id === "near" && locating}
              onClick={() => pickSort(o.id)}
              className={cn(
                "relative h-10 rounded-lg text-body-2 whitespace-nowrap transition-colors duration-300",
                o.id === shown.sort ? "font-semibold text-slate-900" : "font-medium text-slate-600",
                o.id === "near" && locating && "animate-pulse",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div aria-busy={pending} className={cn("transition-opacity duration-200", pending && "opacity-60")}>
        {list.length === 0 ? (
          // 가까운 순: 먼 곳까지 찾아도(서버 pickFarNearest) 없다 = 맞는 공고에 위치가 없다. 다른 정렬로는 볼 수 있으면 그 길을 먼저 권한다
          near && total > 0 ? (
            <AppJobsEmpty
              text="거리를 잴 수 있는 공고가 없어요"
              sub={`조건에 맞는 공고 ${total.toLocaleString("ko-KR")}건은 추천순으로 볼 수 있어요`}
              alt={{ label: "추천순으로 보기", onClick: () => go({ ...latest.current, sort: "recommended" }) }}
              onReset={reset}
            />
          ) : relax && total === 0 ? (
            // 0건: 같은 말("없어요")을 또 하지 않고, 조건 하나를 풀면 몇 건인지 단추로 권한 뒤 맨 앞 것의 공고를 미리 보인다(12/11 피드백).
            // 미리 보이는 공고는 지금 고른 정렬(추천 · 가까운 · 최신 · 마감) 그대로
            <div key={key} className="ah-swap space-y-4 px-5 pt-4 pb-8">
              <section className="rounded-card bg-white p-5">
                <h3 className="text-body-1 font-bold break-keep text-slate-900">조건을 하나 빼면 공고가 있어요</h3>
                <ul className="mt-3 space-y-2">
                  {relax.options.map((o) => (
                    <li key={o.id}>
                      <button
                        type="button"
                        onClick={() => go(o.filter)}
                        className="flex h-14 w-full items-center gap-2 rounded-xl border border-slate-200 pr-3 pl-4 text-left text-body-1 font-semibold text-slate-800"
                      >
                        <span className="min-w-0 flex-1 truncate">{o.label}</span>
                        <span className="shrink-0 text-baro-blue-600">{n(o.count)}건</span>
                        <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={reset} className="mt-2 h-11 w-full text-body-2 font-medium text-slate-600">
                  조건 모두 풀기
                </button>
              </section>
              {relax.rows.length > 0 && (
                <>
                  <div className="px-1 pt-2">
                    <h3 className="text-title-3 font-bold tracking-[-0.02em] text-slate-900">이런 공고는 어때요?</h3>
                    <p className="mt-1 text-body-2 break-keep text-slate-600">
                      {relax.options[0].label} · {n(relax.options[0].count)}건
                    </p>
                  </div>
                  {relax.rows.map((job) => (
                    <AppJobCard key={job.id} job={job} saved={saves.saved.has(job.id)} pop={saves.popped === job.id} onSave={() => saves.toggle(job.id)} />
                  ))}
                  {relax.options[0].count > relax.rows.length && (
                    <button
                      type="button"
                      onClick={() => go(relax.options[0].filter)}
                      className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
                    >
                      {n(relax.options[0].count)}건 모두 보기
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <AppJobsEmpty text="조건에 맞는 공고가 없어요" onReset={reset} />
          )
        ) : (
          <div key={key} className="ah-swap space-y-4 px-5 pt-4 pb-8">
            {/* 30km 안에 없어 더 먼 공고를 보여 줄 때: 빈 화면 대신 사정을 한 줄로 알리고 가까운 순 목록을 그대로 잇는다(12/10 피드백) */}
            {near?.far && (
              <p role="status" className="rounded-card bg-white px-5 py-4 text-body-2 break-keep text-slate-700">
                <span className="block font-semibold text-slate-900">여기서 {nearRadiusLabel(near.radiusKm)} 안에는 맞는 공고가 없어요</span>
                조금 더 먼 곳의 공고를 가까운 순으로 보여 드려요.
              </p>
            )}
            {assessFirst && <AppAssessCard top={null} showing={false} signedIn={Boolean(viewerId)} reward={assessReward} onPick={pickAssess} />}
            {list.map((job, i) => (
              <Fragment key={job.id}>
                <AppJobCard job={job} saved={saves.saved.has(job.id)} pop={saves.popped === job.id} onSave={() => saves.toggle(job.id)} />
                {/* 확정안(12/8): 3번째 공고 뒤에 직업진단 카드 한 장 */}
                {i === assessAt && assess && (
                  <AppAssessCard
                    top={assess === "none" ? null : assess}
                    showing={assess !== "none" && isShowingAssessTop(assess, shown)}
                    signedIn={Boolean(viewerId)}
                    onPick={pickAssess}
                  />
                )}
              </Fragment>
            ))}
            {hasMore && <AppJobsMore onClick={loadMore} busy={loadingMore} />}
            {/* 끝 쪽까지 봤는데 남은 공고가 있으면 말없이 끝나지 않게(12/9 리뷰) */}
            {endNote && <p className="py-2 text-center text-body-2 break-keep text-slate-600">{endNote}</p>}
          </div>
        )}
      </div>
      <AppToTop />
      {/* 알림 한 줄(포인트 알림과 같은 자리 · 모양) */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--ah-toast-bottom,5.25rem)+env(safe-area-inset-bottom))] z-[60] flex justify-center px-5"
      >
        {notice && (
          <p key={notice.n} className="ah-toast w-full max-w-md rounded-2xl bg-slate-900/95 px-4 py-3.5 text-center text-body-2 font-medium break-keep text-white shadow-lg">
            {notice.text}
          </p>
        )}
      </div>
      {sheetFrom && (
        <AppJobsFilterSheet
          filter={sheetFrom}
          defaultRegion={defaultRegion}
          codeName={codeName}
          // 목록을 다시 받는 중이거나 판의 조건이 서버가 그린 조건과 다르면 지금 건수를 모른다(판이 새로 센다)
          total={pending || appJobsSearch(sheetFrom, defaultRegion) !== key ? null : total}
          onApply={(next) => go({ ...next, keyword: latest.current.keyword })}
          onClose={() => setSheetFrom(null)}
        />
      )}
    </div>
  );
}
