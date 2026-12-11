"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUp, CalendarDays, ChevronRight, Clock, createLucideIcon, RotateCcw, Search, Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { REGION_LABELS, WORK_TYPE_LABELS } from "@/lib/labels";
import { APP_JOB_CATEGORIES, isAppCategoryKey } from "@/lib/app-shell/app-job-categories";
import { SIGUNGU_BY_REGION } from "@/lib/regions/sigungu-list";
import { appCategoryName, appJobsSearch, appRegionLabel, clearedAppJobsFilter, type AppAssessTop, type AppJobsFilter } from "@/lib/app-shell/app-jobs-view";
import { SALARY_FILTER_AMOUNTS, SALARY_FILTER_UNITS, salaryFilterShortLabel } from "@/lib/jobs/salary-filter";
import { hereDistanceLabel } from "@/lib/app-shell/app-jobs-near";
import type { Region, WorkType } from "@/types";
import { AppArt } from "./app-art";
import { AppSheet } from "./app-sheet";
import { askLogin } from "./app-login-ask";
import { countAppJobsAction } from "./app-jobs-actions";
import type { AppJobRow } from "./app-jobs-data";
import { MapCategoryIcon } from "./app-job-map-parts";

/*
  앱 일자리 목록의 조각(확정안 lists.tsx · parts.tsx 를 옮김, 12/9 5차). 화면 틀은 app-jobs-screen.tsx.
  - AppJobCard: 확정안 JobCard(v="final") — 회사 · 지역 / 제목 / 꼬리표 / 급여 · 요일 · 마감 · 시간 / 찜하기(별) · 자세히 보기
  - AppJobsFilterSheet: 확정안 FilterSheet — 화면 전체 판에 위쪽 탭(동네 · 직무 · 급여 · 근무 형태 · 추가 조건)으로 나눠, 고르는 대로 "공고 N건 보기"
  - AppAssessCard · AppToTop · AppJobsSearchField · AppJobsEmpty · AppJobsMore: 확정안 AssessCard · ToTop · SearchField · Empty · More
*/

const n = (v: number) => v.toLocaleString("ko-KR");

/** 맨 위로(움직임 줄이기 설정이면 바로). 확정안 parts.tsx scrollToTop */
export const scrollToTop = () =>
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

/** 원화(₩)가 새겨진 동전: 웹 일자리 카드(features/jobs/job-card.tsx)의 그림. 거기서 내보내지 않아 확정안처럼 따로 둔다 */
const WonCoin = createLucideIcon("won-coin", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "coin" }],
  ["path", { d: "M7 8.5l2.5 7 2.5-5.5 2.5 5.5 2.5-7", key: "w" }],
  ["path", { d: "M6.5 12h11", key: "bar" }],
]);

/**
 * 공고 카드(확정안 JobCard v="final"). 카드 어디를 눌러도 공고 상세(/jobs/[id])로 간다(12/9 사용자 요청 — 확정안은 "자세히 보기"만).
 * 제목 링크의 ::after 를 카드 전체에 펼치고, 찜하기 · 자세히 보기 단추는 그 위(relative z-10)에 둔다.
 */
export function AppJobCard({ job, saved, pop, onSave }: { job: AppJobRow; saved: boolean; pop: boolean; onSave: () => void }) {
  // "가까운" 정렬이면 지역 대신 지금 위치에서의 거리(확정안 "회사 · 집에서 약 0.9km" → 지금 위치 기준이라 "여기서")
  const where = job.km !== undefined ? hereDistanceLabel(job.km) : job.location;
  return (
    <article className="relative rounded-card border border-border bg-white p-6 transition-colors has-[a:active]:bg-slate-50">
      {/* 큰 글씨(확정안 12/8)일 때는 회사 이름 한 줄, 지역은 아랫줄로(홈 공고 줄과 같게, · 은 뺀다). 보통 크기는 한 줄 */}
      {/* 직종 그림 + 이 공고만의 딱지(마감 임박 · 새 공고). 색은 여기와 급여 · 자세히 보기에만 쓴다 */}
      <div className="mb-3 flex items-center gap-2">
        {/* 직종 그림은 바탕 없이 그림만(12/10: 바탕색은 뺀다) */}
        <MapCategoryIcon id={job.category} className="size-8 shrink-0" />
        {job.soon && <span className="rounded-full bg-red-50 px-2.5 py-1 text-body-3 font-semibold text-baro-danger">마감 임박</span>}
        {job.fresh && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-body-3 font-semibold text-emerald-700">새 공고</span>}
      </div>
      <p className="text-body-2 whitespace-nowrap text-slate-600">
        <span className="flex min-w-0 gap-x-1 [html[data-ah-big]_&]:flex-wrap">
          <span className="truncate [html[data-ah-big]_&]:basis-full">{job.company}</span>
          {where && (
            <span className="shrink-0">
              <span className="[html[data-ah-big]_&]:hidden">· </span>
              <span className="font-medium text-slate-800">{where}</span>
            </span>
          )}
        </span>
      </p>
      <h3 className="mt-1.5 line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">
        <Link href={`/jobs/${job.id}`} className="after:absolute after:inset-0 after:rounded-card">
          {job.title}
        </Link>
      </h3>
      {job.tags.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-1.5">
          {job.tags.map((t) => (
            <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
              {t}
            </span>
          ))}
        </p>
      )}
      <ul className="mt-4 space-y-2 text-body-1">
        <li className="flex items-center gap-2">
          <WonCoin className="size-5 shrink-0 text-slate-500" aria-hidden />
          {job.typeLabel && <span className="text-slate-600">{job.typeLabel}</span>}
          <span className="min-w-0 font-bold break-keep text-baro-blue">{job.amount}</span>
        </li>
        {/* 근무 요일이 없는 공고도 마감은 늘 보인다. 7일 안이면 마감만 빨강 */}
        <li className="flex items-center gap-2 text-slate-800">
          <CalendarDays className="size-5 shrink-0 text-slate-500" aria-hidden />
          {job.days && `${job.days} · `}
          <span className={cn(job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</span>
        </li>
        {job.hours && (
          <li className="flex items-center gap-2 text-slate-800">
            <Clock className="size-5 shrink-0 text-slate-500" aria-hidden />
            {job.hours}
          </li>
        )}
      </ul>
      <div className="pointer-events-none relative z-10 mt-5 grid grid-cols-[auto_1fr] gap-2 *:pointer-events-auto">
        {/* 찜하기(확정안 12/7: 찜은 웹사이트처럼 별). 손님이면 로그인 시트(useSavedJobs) */}
        <button
          type="button"
          aria-pressed={saved}
          onClick={onSave}
          className={cn(
            "flex h-13 items-center gap-1.5 rounded-xl border px-4 text-body-1 font-medium text-slate-800",
            saved ? "border-slate-800" : "border-slate-300",
          )}
        >
          <Star className={cn("size-5", saved && "fill-baro-blue text-baro-blue", saved && pop && "ah-pop")} aria-hidden />
          {/* 두 글을 한 칸에 겹쳐 두고 하나만 보인다 — 찜하기 ↔ 찜 완료 사이 단추 너비가 바뀌지 않게(12/11 피드백) */}
          <span className="grid">
            <span className={cn("col-start-1 row-start-1", saved && "invisible")}>찜하기</span>
            <span className={cn("col-start-1 row-start-1", !saved && "invisible")}>찜 완료</span>
          </span>
        </button>
        <Link href={`/jobs/${job.id}`} tabIndex={-1} aria-hidden className="flex h-13 items-center justify-center rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-900">
          자세히 보기
        </Link>
      </div>
    </article>
  );
}

/**
 * 직업진단 카드(확정안 AssessCard, 12/8). 3번째 공고 뒤에 한 장. 출석 · 상담 카드와 같은 모양(그림 + 위 작은 파란 글씨 + 아래 굵은 글씨).
 * 진단 전(top 없음)이면 진단으로, 받았으면 맨 위 추천 직업의 공고로 목록을 좁힌다(onPick). 이미 그 직업을 보고 있으면(showing) 결과 화면으로.
 */
export function AppAssessCard({
  top,
  showing,
  signedIn,
  reward = null,
  onPick,
}: {
  top: AppAssessTop | null;
  showing: boolean;
  signedIn: boolean;
  /** 진단 전 회원이 끝내면 받는 교육포인트(윗줄에 적는다) */
  reward?: { amount: number; verified: boolean } | null;
  onPick: (top: AppAssessTop) => void;
}) {
  const inner = (
    <>
      <AppArt name="assess" className="size-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-baro-blue-600">
          {!top
            ? reward
              ? `${reward.verified ? "끝내면" : "끝내고 휴대폰 인증하면"} 교육포인트 ${n(reward.amount)}P`
              : "어떤 일이 맞을지 모르겠다면"
            : showing ? "진단에서 잘 맞았던 일이에요" : "직업진단에서 잘 맞았던 일"}
        </span>
        <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">
          {!top ? "직업진단 받기 · 약 3~5분" : showing ? "직업진단 결과 다시 보기" : `${top.name} 공고만 보기`}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-600" aria-hidden />
    </>
  );
  const cls = "flex w-full items-center gap-4 rounded-card bg-white p-5 text-left";
  return !top || showing ? (
    <Link
      href={top ? top.resultHref : "/assessment"}
      // 결과 화면은 로그인이 필요하다 — 손님은 웹 로그인 화면 대신 로그인 시트(로그인 뒤 그 결과로, 12/9 리뷰)
      onClick={(e) => {
        if (top && !signedIn && askLogin("assessResult", top.resultHref)) e.preventDefault();
      }}
      className={cls}
    >
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={() => onPick(top)} className={cls}>
      {inner}
    </button>
  );
}

/**
 * 위로 가기(확정안 ToTop): 두 화면쯤 내려가면 오른쪽 아래(아래 탭 위)에 흰 동그라미 ↑ 가 떠오른다. 맨 위에선 숨김.
 * 아이폰의 상태 표시줄 누르기를 모르는 사람 · 안드로이드를 위해
 */
export function AppToTop() {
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

/** 검색 칸(확정안 SearchField). 엔터(키보드 "검색")는 기다리지 않고 바로 찾는다 */
export function AppJobsSearchField({
  value,
  onChange,
  onSubmit,
  className,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  className?: string;
}) {
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        onSubmit();
      }}
    >
      <label
        className={cn(
          "flex h-13 items-center gap-2 rounded-2xl bg-baro-field px-4 has-[input:focus-visible]:outline-[3px] has-[input:focus-visible]:outline-baro-blue",
          className,
        )}
      >
        <Search className="size-6 shrink-0 text-slate-600" aria-hidden />
        <span className="sr-only">공고 검색</span>
        <input
          type="search"
          enterKeyHint="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="예: 요양보호사"
          className="h-full min-w-0 flex-1 bg-transparent text-body-1 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button type="button" aria-label="검색어 지우기" onClick={() => onChange("")} className="-mr-2 flex size-11 items-center justify-center text-slate-600">
            <X className="size-5" aria-hidden />
          </button>
        )}
      </label>
    </form>
  );
}

/**
 * 맞는 공고가 없을 때. alt 가 있으면(가까운 순인데 위치를 잴 수 있는 공고가 없을 때의 "추천순으로 보기") 그 단추를 파랗게 먼저 두고,
 * "조건 모두 풀기"는 테두리 단추로 낮춘다 — 애써 고른 조건을 지우는 것보다 덜 잃는 길을 먼저 권한다(12/10 피드백).
 */
export function AppJobsEmpty({
  text,
  sub,
  alt,
  onReset,
}: {
  text: string;
  sub?: string;
  alt?: { label: string; onClick: () => void };
  onReset: () => void;
}) {
  return (
    <div className="px-5 py-14 text-center">
      <p className="text-body-1 font-semibold break-keep text-slate-900">{text}</p>
      {sub && <p className="mt-1.5 text-body-2 break-keep text-slate-600">{sub}</p>}
      <div className="mt-5 flex flex-col items-center gap-2.5">
        {alt && (
          <button type="button" onClick={alt.onClick} className="h-14 min-w-52 rounded-xl bg-baro-blue px-7 text-body-1 font-semibold text-white">
            {alt.label}
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          className={cn(
            "h-14 min-w-52 rounded-xl px-7 text-body-1 font-semibold",
            alt ? "border border-slate-300 text-slate-800" : "bg-baro-blue text-white",
          )}
        >
          조건 모두 풀기
        </button>
      </div>
    </div>
  );
}

/** 공고 더 보기(확정안 More). 다음 쪽을 서버에서 받는 동안은 누를 수 없다 */
export function AppJobsMore({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy}
      className="mt-2 h-14 w-full rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800 disabled:text-slate-500"
    >
      {busy ? "공고를 불러오는 중…" : "공고 더 보기"}
    </button>
  );
}

const chip = (on: boolean) =>
  cn(
    "h-11 rounded-full border px-4 text-body-2 whitespace-nowrap",
    on ? "border-baro-blue bg-baro-blue-50 font-semibold text-baro-blue" : "border-slate-300 bg-white font-medium text-slate-800",
  );

const REGIONS = Object.entries(REGION_LABELS) as [Region, string][];
const WORK_TYPES = Object.entries(WORK_TYPE_LABELS) as [WorkType, string][];

/** 조건 판 위쪽 탭(12/11). 고를 거리가 많아 한 판에 다 펼치면 길어서, 누른 탭의 선택지만 보인다 */
const FILTER_TABS = [
  { key: "region", label: "동네" },
  { key: "category", label: "직무" },
  { key: "pay", label: "급여" },
  { key: "work", label: "근무 형태" },
  { key: "more", label: "추가 조건" },
] as const;
type FilterTab = (typeof FILTER_TABS)[number]["key"];

/** 고른 조건 알약 하나: 무엇을 골랐는지 · 어느 탭인지 · X 로 그 조건만 풀 때 바꿀 값 */
type PickedPill = { key: string; text: string; tab: FilterTab; clear: Partial<AppJobsFilter> };

/**
 * 판 맨 위 고른 조건 알약(12/11: "내가 고른 조건" 글 줄 대신). 알약을 누르면 그 탭으로, X 를 누르면 그 조건만 푼다.
 * 추가 조건의 세 가지는 따로 풀 수 있게 알약도 따로.
 */
function pickedPills(f: AppJobsFilter, codeName?: string): PickedPill[] {
  const pills: PickedPill[] = [];
  if (f.region) pills.push({ key: "region", text: appRegionLabel(f), tab: "region", clear: { region: "", sgg: [] } });
  if (f.category.length)
    pills.push({ key: "category", text: f.category.map((c) => appCategoryName(c, codeName)).join(" · "), tab: "category", clear: { category: [] } });
  if (f.pay) pills.push({ key: "pay", text: salaryFilterShortLabel(f.pay, f.payMin), tab: "pay", clear: { pay: "", payMin: undefined } });
  if (f.work) pills.push({ key: "work", text: WORK_TYPE_LABELS[f.work], tab: "work", clear: { work: "" } });
  if (f.beginner) pills.push({ key: "beginner", text: "경력 무관", tab: "more", clear: { beginner: false } });
  if (f.closingSoon) pills.push({ key: "closingSoon", text: "마감 임박", tab: "more", clear: { closingSoon: false } });
  if (f.direct) pills.push({ key: "direct", text: "사장님 직접 공고", tab: "more", clear: { direct: false } });
  return pills;
}

/**
 * 조건 바꾸기(확정안 FilterSheet): 화면 전체를 덮는 판. 위쪽 탭(동네 · 직무 · 급여 · 근무 형태 · 추가 조건, 12/11 "더 보기"에서 이름 바꿈)을 누르면 그 선택지만 보인다(12/11).
 * 그 위에 고른 조건을 알약으로(누르면 그 탭, X 로 그 조건만 풀기). 고르는 대로 건수가 바뀐다.
 * 운영에 맞춘 것: 동네는 시·도를 먼저 고르고 그 아래 시·군·구(확정안은 한 시의 구만). 근무시간은 공고에 거를 값이 없어 뺐고,
 * 추가 조건의 "공공 일자리만"도 거를 값이 없어 웹 검색바에 있는 경력 무관만 · 마감 임박만 · 사장님 직접 공고만으로 둔다.
 * 건수는 고를 때마다 서버에 묻는다(잠깐 쉬었다가, countAppJobsAction).
 */
export function AppJobsFilterSheet({
  filter,
  defaultRegion,
  codeName,
  total,
  onApply,
  onClose,
}: {
  filter: AppJobsFilter;
  defaultRegion: Region | null;
  /** 직업진단에서 온 직종 코드의 이름 */
  codeName?: string;
  /** 지금 조건의 건수(판을 연 순간의 "공고 N건 보기"). 모르면 null(판이 센다) */
  total: number | null;
  onApply: (next: AppJobsFilter) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filter);
  const [tab, setTab] = useState<FilterTab>("region");
  const pills = pickedPills(draft, codeName);
  const search = appJobsSearch(draft, defaultRegion);
  const [counted, setCounted] = useState(() => ({ search: total === null ? "(모름)" : appJobsSearch(filter, defaultRegion), n: total ?? 0 }));
  const count = counted.search === search ? counted.n : null;
  useEffect(() => {
    if (counted.search === search) return;
    let live = true;
    const t = setTimeout(() => {
      countAppJobsAction(search)
        .then((value) => {
          if (live) setCounted({ search, n: value });
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [search, counted.search]);

  const set = (patch: Partial<AppJobsFilter>) => setDraft((d) => ({ ...d, ...patch }));
  // 업무 칸은 확정안 일곱 개(app-job-categories, 지도 직종 칸과 같은 이름 · 차례). 직업진단 결과에서 온 직종 코드 ·
  // 앱 칸에 없는 웹 묶음(사회복지사 등, 홈 희망 직종 링크로 들어옴)은 끝에 따로 보인다
  const codes = filter.category.filter((c) => !isAppCategoryKey(c));
  const sigungus = draft.region ? SIGUNGU_BY_REGION[draft.region] : [];

  return (
    <AppSheet label="조건 바꾸기" onClose={onClose} page className="pt-[env(safe-area-inset-top)]">
      {(close) => (
        <>
          <div className="mx-auto flex h-14 w-full max-w-xl items-center justify-between pr-2 pl-5">
            <h2 className="text-title-3 font-semibold text-slate-900">조건 바꾸기</h2>
            <button type="button" onClick={close} aria-label="닫기" className="flex size-12 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          {/* 고른 조건 알약(누르면 그 탭, X 는 그 조건만 풀기). 고른 게 없으면 줄째 숨긴다 */}
          {pills.length > 0 && (
            <ul aria-label="고른 조건" className="mx-auto flex w-full max-w-xl shrink-0 gap-2 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
              {pills.map((p) => (
                <li key={p.key} className="flex h-10 shrink-0 items-center rounded-full bg-baro-blue-50 pl-3.5 text-body-2 font-semibold text-baro-blue-600">
                  <button type="button" onClick={() => setTab(p.tab)} className="whitespace-nowrap">
                    {p.text}
                  </button>
                  <button type="button" aria-label={`${p.text} 빼기`} onClick={() => set(p.clear)} className="flex size-10 items-center justify-center">
                    <X className="size-4" strokeWidth={2.4} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {/* 위쪽 탭: 누른 탭의 선택지만 아래에 보인다. 좁은 화면 · 큰 글씨에서는 옆으로 밀어 본다 */}
          <div role="tablist" aria-label="조건 종류" className="mx-auto flex w-full max-w-xl shrink-0 gap-1 overflow-x-auto border-b border-border px-3 [scrollbar-width:none]">
            {FILTER_TABS.map((t) => {
              return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`filter-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls="filter-tab-panel"
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex h-12 shrink-0 items-center border-b-[3px] px-3 text-body-1 whitespace-nowrap",
                  tab === t.key ? "border-slate-900 font-semibold" : "border-transparent font-medium",
                  tab === t.key ? "text-slate-900" : "text-slate-500",
                )}
              >
                {t.label}
              </button>
              );
            })}
          </div>
          <div id="filter-tab-panel" role="tabpanel" aria-labelledby={`filter-tab-${tab}`} className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-5 pb-6">
            {tab === "region" && (
              <>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!draft.region} onClick={() => set({ region: "", sgg: [] })} className={chip(!draft.region)}>
                  전국
                </button>
                {REGIONS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={draft.region === id} onClick={() => set({ region: id, sgg: [] })} className={chip(draft.region === id)}>
                    {label}
                  </button>
                ))}
              </div>
              {draft.region && sigungus.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  <button type="button" aria-pressed={draft.sgg.length === 0} onClick={() => set({ sgg: [] })} className={chip(draft.sgg.length === 0)}>
                    {REGION_LABELS[draft.region]} 전체
                  </button>
                  {sigungus.map((name) => (
                    <button key={name} type="button" aria-pressed={draft.sgg.includes(name)} onClick={() => set({ sgg: [name] })} className={chip(draft.sgg.includes(name))}>
                      {name}
                    </button>
                  ))}
                </div>
              )}
              </>
            )}
            {tab === "category" && (
              <>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={draft.category.length === 0} onClick={() => set({ category: [] })} className={chip(draft.category.length === 0)}>
                  모든 직무
                </button>
                {[...APP_JOB_CATEGORIES.map((c) => c.key), ...codes].map((id) => (
                  <button key={id} type="button" aria-pressed={draft.category.includes(id)} onClick={() => set({ category: [id] })} className={chip(draft.category.includes(id))}>
                    {appCategoryName(id, codeName)}
                  </button>
                ))}
              </div>
              </>
            )}
            {tab === "pay" && (
              <>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!draft.pay} onClick={() => set({ pay: "", payMin: undefined })} className={chip(!draft.pay)}>
                  모든 급여
                </button>
                {SALARY_FILTER_UNITS.map((u) => (
                  <button key={u.key} type="button" aria-pressed={draft.pay === u.key} onClick={() => set({ pay: u.key, payMin: undefined })} className={chip(draft.pay === u.key)}>
                    {u.label}
                  </button>
                ))}
              </div>
              {draft.pay && (
                <>
                  <h4 className="mt-5 text-body-2 font-semibold text-slate-800">최소 금액</h4>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button type="button" aria-pressed={draft.payMin === undefined} onClick={() => set({ payMin: undefined })} className={chip(draft.payMin === undefined)}>
                      상관없음
                    </button>
                    {SALARY_FILTER_AMOUNTS[draft.pay].map((a) => (
                      <button key={a.value} type="button" aria-pressed={draft.payMin === a.value} onClick={() => set({ payMin: a.value })} className={chip(draft.payMin === a.value)}>
                        {a.label} 이상
                      </button>
                    ))}
                  </div>
                </>
              )}
              </>
            )}
            {tab === "work" && (
              <>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!draft.work} onClick={() => set({ work: "" })} className={chip(!draft.work)}>
                  모든 형태
                </button>
                {WORK_TYPES.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={draft.work === id} onClick={() => set({ work: id })} className={chip(draft.work === id)}>
                    {label}
                  </button>
                ))}
              </div>
              </>
            )}
            {tab === "more" && (
              <>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={draft.beginner} onClick={() => set({ beginner: !draft.beginner })} className={chip(draft.beginner)}>
                  경력 무관만
                </button>
                <button type="button" aria-pressed={draft.closingSoon} onClick={() => set({ closingSoon: !draft.closingSoon })} className={chip(draft.closingSoon)}>
                  마감 임박만
                </button>
                <button type="button" aria-pressed={draft.direct} onClick={() => set({ direct: !draft.direct })} className={chip(draft.direct)}>
                  사장님 직접 공고만
                </button>
              </div>
              </>
            )}
          </div>
          <div className="mx-auto w-full max-w-xl border-t border-border px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {/* 0건이면 단추에 0을 띄우지 않고, 다음에 할 일을 한 줄로 알린다(12/11 피드백 1안) */}
          {count === 0 && (
            <p role="status" className="mb-3 text-body-2 font-medium break-keep text-slate-700">
              지금은 맞는 공고가 없어요. 조건을 하나 빼 보세요.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDraft(clearedAppJobsFilter(draft, defaultRegion, true))}
              className="flex h-14 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-body-1 font-medium text-slate-800"
            >
              <RotateCcw className="size-5" aria-hidden />
              처음으로
            </button>
            {/* 0건이어도 누를 수 있다: 목록의 "조건에 맞는 공고가 없어요" 화면(처음으로 · 다른 길)으로 이어진다 */}
            <button
              type="button"
              aria-busy={count === null}
              onClick={() => {
                onApply(draft);
                close();
              }}
              className="h-14 flex-1 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
            >
              {count === null ? "맞는 공고 보기" : count === 0 ? "이 조건으로 보기" : `공고 ${n(count)}건 보기`}
            </button>
          </div>
          </div>
        </>
      )}
    </AppSheet>
  );
}
