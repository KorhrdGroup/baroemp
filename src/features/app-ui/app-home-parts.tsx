"use client";

import { Suspense, use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Star } from "lucide-react";
import { toggleJobBookmarkAction } from "@/features/jobs/job-actions";
import { JOB_BOOKMARK_SYNC_EVENT } from "@/features/jobs/job-bookmark-button";
import { checkInAction } from "@/features/points/points-actions";
import { checkedInHereToday, markCheckedInHere } from "@/features/points/points-checkin";
import { announcePoints, CHECK_IN_LABEL, POINTS_EARNED_EVENT } from "@/features/points/points-toast";
import { cn } from "@/lib/utils";
import { AppArt } from "./app-art";
import { askLogin } from "./app-login-sheet";
import { AppPointsUseSheet } from "./app-points-use-sheet";

/*
  앱 홈(확정안)에서 누르면 화면이 바뀌는 조각: 조건별 공고 탭(별 = 찜) · 출석 카드 · 교육포인트 칸.
  공고는 서버에서 줄 단위로 줄여(HomeJobRow) 넘긴다. 데이터는 features/app-ui/app-home.tsx 가 읽는다.
*/

/** 홈 공고 한 줄에 쓰는 값만(공고 전체를 넘기지 않는다) */
export interface HomeJobRow {
  id: string;
  title: string;
  company: string;
  location: string;
  typeLabel?: string;
  amount: string;
  deadline: string;
  urgent: boolean;
  /** 근무 요일 · 시간 "주5일 · 09:00~18:00"(원문에서 읽음, 없으면 "") */
  time: string;
  tags: string[];
}

export interface HomeJobTab {
  id: string;
  label: string;
  /** 진행 중인 채로 받으면(맞춤 추천) 그 탭을 고를 때만 기다린다 */
  jobs: HomeJobRow[] | Promise<HomeJobRow[]>;
  moreHref: string;
  moreLabel: string;
}

/**
 * 이 회원이 이번 방문 중 바꾼 찜(공고 번호 → 켬/끔). 공고를 열었다가 뒤로 돌아와 옛 화면 데이터(라우터 기억)가 다시 보여도
 * 방금 바꾼 별이 되돌아가 보이지 않게, 서버가 준 찜 목록 위에 덮어 쓴다.
 * - 공고 상세 · 마이 찜 목록의 찜 단추(JobBookmarkButton)가 보내는 알림도 받아 같이 적는다(홈이 화면에 없을 때 바꾼 것 포함)
 * - 다른 회원으로 바뀌면 비운다(같은 기기에서 앞 회원의 별이 남지 않게, 12/8 리뷰)
 */
const savedOverrides = new Map<string, boolean>();
let overridesOwner: string | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(JOB_BOOKMARK_SYNC_EVENT, (e) => {
    const { jobId, bookmarked } = (e as CustomEvent<{ jobId: string; bookmarked: boolean }>).detail;
    savedOverrides.set(jobId, bookmarked);
  });
}

/** 서버 찜 목록 위에 이 회원의 기억을 덮는다. 다른 회원이면 기억부터 비운다 */
function withOverrides(viewerId: string, savedIds: string[]) {
  if (overridesOwner !== viewerId) {
    savedOverrides.clear();
    overridesOwner = viewerId;
  }
  const set = new Set(savedIds);
  for (const [id, on] of savedOverrides) {
    if (on) set.add(id);
    else set.delete(id);
  }
  return set;
}

/** 찜(별). 회원은 실제 찜(toggleJobBookmarkAction)에 바로 저장하고, 손님은 로그인 시트(askLogin "save")를 띄운다. 앱 일자리 목록(app-jobs-screen)도 같은 것을 쓴다 */
export function useSavedJobs(viewerId: string | null, savedIds: string[]) {
  // 손님은 찜이 없다(로그아웃 뒤 같은 화면에서 회원 때 켠 별이 남아 보이지 않게)
  const [saved, setSaved] = useState(() => (viewerId ? withOverrides(viewerId, savedIds) : new Set<string>()));
  // 서버가 새 찜 목록을 주면(새로 고침 · 다시 그리기) 그 값 위에 다시 맞춘다
  const idsKey = savedIds.join(",");
  const [seenKey, setSeenKey] = useState(idsKey);
  if (seenKey !== idsKey) {
    setSeenKey(idsKey);
    setSaved(viewerId ? withOverrides(viewerId, savedIds) : new Set<string>());
  }
  const router = useRouter();
  /** 방금 켠 별만 한 번 톡 튄다(목록을 다시 그릴 때마다 튀지 않게) */
  const [popped, setPopped] = useState<string | null>(null);
  const pending = useRef(new Set<string>());

  const apply = (jobId: string, on: boolean) => {
    setSaved((prev) => {
      const next = new Set(prev);
      if (on) next.add(jobId);
      else next.delete(jobId);
      return next;
    });
  };

  // 화면에 함께 떠 있는 다른 찜 단추와 맞춘다(같은 알림을 보내고 받는다)
  useEffect(() => {
    if (!viewerId) return;
    const onSync = (e: Event) => {
      const { jobId, bookmarked } = (e as CustomEvent<{ jobId: string; bookmarked: boolean }>).detail;
      apply(jobId, bookmarked);
    };
    window.addEventListener(JOB_BOOKMARK_SYNC_EVENT, onSync);
    return () => window.removeEventListener(JOB_BOOKMARK_SYNC_EVENT, onSync);
  }, [viewerId]);

  const broadcast = (jobId: string, bookmarked: boolean) =>
    window.dispatchEvent(new CustomEvent(JOB_BOOKMARK_SYNC_EVENT, { detail: { jobId, bookmarked } }));

  const toggle = (jobId: string) => {
    if (!viewerId) {
      // 시트를 띄울 수 없으면(서버가 본 로그인 상태와 잠깐 엇갈린 때) 로그인 화면으로
      if (!askLogin("save")) router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    // 저장이 끝나기 전에 또 누르면 무시한다(켬 · 끔 요청이 엇갈려 도착하지 않게)
    if (pending.current.has(jobId)) return;
    const on = !saved.has(jobId);
    broadcast(jobId, on);
    setPopped(on ? jobId : null);
    pending.current.add(jobId);
    toggleJobBookmarkAction({ jobId, action: on ? "add" : "remove" })
      .catch(() => broadcast(jobId, !on))
      .finally(() => pending.current.delete(jobId));
  };

  return { saved, popped, toggle };
}

/** 확정안 "조건별로 둘러보기": 알약 탭 + 공고 다섯 줄(별 = 찜) + 탭에 맞춘 "… 더 보기" */
export function HomeJobTabs({
  title,
  tabs,
  signedIn,
  viewerId = null,
  savedIds = [],
}: {
  title: string;
  tabs: HomeJobTab[];
  signedIn: boolean;
  /** 로그인한 회원 번호(손님은 없음). 찜 기억을 회원마다 따로 두는 데 쓴다 */
  viewerId?: string | null;
  /** 회원이 이미 찜한 공고 번호 */
  savedIds?: string[];
}) {
  const usable = tabs.filter((t) => !Array.isArray(t.jobs) || t.jobs.length > 0);
  const [tabId, setTabId] = useState(usable[0]?.id);
  const saves = useSavedJobs(signedIn ? viewerId : null, savedIds);
  const tab = usable.find((t) => t.id === tabId) ?? usable[0];
  if (!tab) return null;
  return (
    <section className="mx-5 mb-4 rounded-card bg-white pt-5 pb-5">
      <h2 className="px-5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{title}</h2>
      {/* 탭 구조(tablist · tab · tabpanel). 바뀐 목록 대신 "○○ 공고 5건" 한 줄만 읽어 준다 */}
      <div role="tablist" aria-label={title} className="scrollbar-hidden mt-3 flex gap-1.5 overflow-x-auto px-5">
        {usable.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`home-tab-${t.id}`}
            aria-selected={t.id === tab.id}
            aria-controls="home-tab-panel"
            onClick={() => setTabId(t.id)}
            className={cn(
              "h-11 shrink-0 rounded-full border bg-white px-3 text-body-2 whitespace-nowrap",
              t.id === tab.id ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-800",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {Array.isArray(tab.jobs)
          ? `${tab.label.endsWith("공고") ? tab.label : `${tab.label} 공고`} ${tab.jobs.length}건`
          : `${tab.label} 공고`}
      </p>
      <div role="tabpanel" id="home-tab-panel" aria-labelledby={`home-tab-${tab.id}`}>
        {Array.isArray(tab.jobs) ? (
          <JobList key={tab.id} jobs={tab.jobs} saves={saves} />
        ) : (
          <Suspense
            key={tab.id}
            fallback={<p className="px-5 py-10 text-center text-body-2 text-slate-500">맞는 공고를 고르는 중이에요…</p>}
          >
            <PendingJobList jobs={tab.jobs} saves={saves} />
          </Suspense>
        )}
      </div>
      <div className="px-5">
        <Link
          href={tab.moreHref}
          className="mt-2 flex h-14 items-center justify-center gap-1 rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800 active:bg-slate-50"
        >
          {tab.moreLabel}
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

type Saves = ReturnType<typeof useSavedJobs>;

function JobList({ jobs, saves }: { jobs: HomeJobRow[]; saves: Saves }) {
  return (
    <ul className="ah-swap mt-2 divide-y divide-border px-5">
      {jobs.map((job) => (
        <li key={job.id} className="relative">
          <HomeJobItem job={job} />
          <SaveStar on={saves.saved.has(job.id)} pop={saves.popped === job.id} onClick={() => saves.toggle(job.id)} />
        </li>
      ))}
    </ul>
  );
}

function PendingJobList({ jobs, saves }: { jobs: Promise<HomeJobRow[]>; saves: Saves }) {
  const list = use(jobs);
  if (list.length === 0) return <p className="px-5 py-10 text-center text-body-2 text-slate-500">아직 더 보여 드릴 맞는 공고가 없어요</p>;
  return <JobList jobs={list} saves={saves} />;
}

/**
 * 공고 한 줄(확정안 JobItem): 제목 / 회사 · 지역 / 급여 / 근무 요일 · 시간 · 마감 / 꼬리표.
 * 별은 위쪽에만 있으니 별 자리(pr-12)는 제목 · 회사 줄만 비우고, 급여 · 근무시간 · 꼬리표 줄은 끝까지 쓴다.
 * 급여는 자르지 않고(…) 줄을 바꾼다. 마감은 근무 요일 · 시간 줄 끝에, 7일 안이면 마감만 빨강.
 */
function HomeJobItem({ job }: { job: HomeJobRow }) {
  return (
    <Link href={`/jobs/${job.id}`} className="block py-5 active:bg-slate-50">
      <p className="line-clamp-2 pr-12 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</p>
      {/* 큰 글씨(확정안 12/8)일 때는 회사 이름이 "삼성노…"처럼 잘리지 않게 회사 한 줄, 지역은 아랫줄로(· 은 뺀다). 보통 크기는 한 줄 */}
      <p className="mt-2 flex min-w-0 gap-1 pr-12 text-body-2 whitespace-nowrap text-slate-600 [html[data-ah-big]_&]:flex-wrap [html[data-ah-big]_&]:gap-y-0">
        <span className="truncate [html[data-ah-big]_&]:basis-full">{job.company}</span>
        {job.location && (
          <span className="shrink-0">
            <span className="[html[data-ah-big]_&]:hidden">· </span>
            <span className="font-medium text-slate-800">{job.location}</span>
          </span>
        )}
      </p>
      {/* 큰 글씨: 짧은 줄이 하나씩 쌓여 오른쪽이 비어 보여, 마감을 급여 바로 뒤에 붙여 한 줄을 줄인다.
          급여가 길면 마감만 다음 줄로(flex-wrap), 그때 줄 앞에 "·"가 남지 않게 점 없이 띄우기만 한다(확정안 12/8) */}
      <p className="mt-2 flex items-baseline gap-1.5 [html[data-ah-big]_&]:flex-wrap [html[data-ah-big]_&]:gap-x-2.5">
        {job.typeLabel && <span className="shrink-0 text-body-2 text-slate-600">{job.typeLabel}</span>}
        <span className="min-w-0 text-body-1 font-semibold break-keep text-slate-900">{job.amount}</span>
        <span className="hidden shrink-0 text-body-2 font-medium text-slate-700 [html[data-ah-big]_&]:inline">
          <span className={cn(job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</span>
        </span>
      </p>
      {/* 큰 글씨에서는 마감이 급여 줄로 가니 여기엔 근무 요일 · 시간만, 없으면 줄째 숨긴다 */}
      <p className={cn("mt-0.5 text-body-2 font-medium text-slate-700", !job.time && "[html[data-ah-big]_&]:hidden")}>
        {job.time}
        <span className="[html[data-ah-big]_&]:hidden">
          {job.time && " · "}
          <span className={cn(job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</span>
        </span>
      </p>
      {/* 꼬리표 줄은 없어도 둔다(확정안 JobItem: 빈 줄이 아래 8px 여백이 되어 줄 높이가 고르다) */}
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-body-3">
        {job.tags.map((t) => (
          <span key={t} className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">
            {t}
          </span>
        ))}
      </p>
    </Link>
  );
}

/** 공고 줄 오른쪽 위 별(찜). 누르는 칸은 44px, 보이는 동그라미는 32px. 켤 때 한 번 톡(.ah-pop). 앱 일자리 지도 판 줄(app-job-map-parts)도 쓴다 */
export function SaveStar({ on, pop, onClick }: { on: boolean; pop: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={on ? "찜 취소" : "찜하기"}
      aria-pressed={on}
      className="absolute top-2.5 -right-1.5 flex size-11 items-center justify-center rounded-full"
    >
      <span
        className={cn(
          "flex size-8 items-center justify-center rounded-full border",
          on ? "border-baro-blue-100 bg-baro-blue-50 text-baro-blue" : "border-border bg-white text-slate-400",
        )}
      >
        <Star className={cn("size-[18px]", on && "fill-current", on && pop && "ah-pop")} aria-hidden />
      </span>
    </button>
  );
}

/** 포인트가 쌓였다는 알림(points-toast)을 듣는다. 홈 · 마이에 머무는 동안 잔액 · 출석 카드가 바로 바뀌게 */
export function usePointsEarned(onEarned: (amount: number, label: string) => void) {
  const latest = useRef(onEarned);
  useEffect(() => {
    latest.current = onEarned;
  });
  useEffect(() => {
    const listener = (e: Event) => {
      const { amount, label } = (e as CustomEvent<{ amount: number; label: string }>).detail;
      latest.current(amount, label);
    };
    window.addEventListener(POINTS_EARNED_EVENT, listener);
    return () => window.removeEventListener(POINTS_EARNED_EVENT, listener);
  }, []);
}

/** 노란 동전 P(교육포인트 표시). 포인트 숫자 앞에만 쓰는, 파랑 말고 유일한 색 */
function Coin() {
  return (
    <span
      aria-hidden
      className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#FFC233] text-[0.6875rem] font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.12)]"
    >
      P
    </span>
  );
}

/** 다음 할 일 카드 아래 한 줄: 왼쪽 최근 7일 구직활동, 오른쪽 내 교육포인트(포인트를 끈 때는 구직활동만).
 * 포인트가 쌓이면 바로 더해 보이고, 화면 데이터도 새로 받는다(router.refresh). 그래야 공고를 봤다가 뒤로 돌아와도
 * 처음 받아 둔 옛 화면(적립 전 잔액 · 출석 전 카드)이 다시 보이지 않는다. 부모가 key 로 새 값마다 새로 그린다 */
export function ActivityStrip({ activity, points, creditOff = false }: { activity: number; points: number | null; creditOff?: boolean }) {
  const router = useRouter();
  const [added, setAdded] = useState(0);
  // 교육포인트 칸 → 쓰는 곳 시트(확정안 UseSheet final, 12/9 쓰기 1단계)
  const [useSheet, setUseSheet] = useState(false);
  usePointsEarned((amount) => {
    if (points === null) return;
    setAdded((a) => a + amount);
    router.refresh();
  });
  // 이름표가 칸보다 길면 "최근 7일 / 구직활동"처럼 낱말 단위로 넘긴다(확정안 12/8)
  const cell = (label: string, value: string, coin = false) => (
    <span className="min-w-0">
      <span className="block text-body-3 break-keep text-slate-700">{label}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-title-3 font-semibold text-slate-900">
        {coin && <Coin />}
        {value}
      </span>
    </span>
  );
  // 줄이 19em 보다 좁으면(좁은 휴대폰 · 큰 글씨) 두 칸을 위아래로 쌓고 구분선도 가로로(확정안 activity.tsx ActivityStrip)
  return (
    <div className="@container mt-2">
      <ul className={cn("grid", points === null ? "grid-cols-1" : "grid-cols-2 @max-[19em]:grid-cols-1")}>
        <li>
          {/* 확정안: 구직활동 칸은 최근 7일 구직활동 목록으로(12/9) */}
          <Link href="/mypage/activity" className="flex min-h-18 items-center justify-between gap-1 py-3 pr-3 pl-5">
            {cell("최근 7일 구직활동", `${activity.toLocaleString("ko-KR")}번`)}
            <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
          </Link>
        </li>
        {points !== null && (
          <li className="relative before:absolute before:inset-y-4 before:left-0 before:w-px before:bg-slate-300 @max-[19em]:before:inset-x-5 @max-[19em]:before:top-0 @max-[19em]:before:bottom-auto @max-[19em]:before:h-px @max-[19em]:before:w-auto">
            <button
              type="button"
              onClick={() => setUseSheet(true)}
              aria-haspopup="dialog"
              className="flex min-h-18 w-full items-center justify-between gap-1 py-3 pr-3 pl-5 text-left"
            >
              {cell("내 교육포인트", `${(points + added).toLocaleString("ko-KR")}P`, true)}
              <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
            </button>
          </li>
        )}
      </ul>
      {useSheet && points !== null && <AppPointsUseSheet points={points + added} creditOff={creditOff} onClose={() => setUseSheet(false)} />}
    </div>
  );
}

/**
 * 출석 카드. 출석은 홈을 열면 자동으로 된다(points-checkin). 그 알림을 들으면 "출석 완료"로 바뀌고(화면 데이터는 위 ActivityStrip 이 새로 받는다),
 * 자동 출석이 아직이면 눌러서 바로 출석한다. 휴대폰 인증 전에는 출석 포인트가 쌓이지 않아 인증으로 보낸다.
 * 값은 서버가 준 것이 기준이다. 이 카드가 혼자 "완료"로 정하는 것은 적립 알림을 받았을 때뿐이다.
 * 가는 곳: 출석 뒤 → 출석 체크 화면(/mypage/attendance), 인증 전 → 인증 카드가 있는 내 교육포인트(/mypage/points).
 */
export function AttendCard({
  userId,
  verified,
  checkedToday,
  streak,
  amount,
  firstWeek,
}: {
  userId: string;
  verified: boolean;
  checkedToday: boolean;
  streak: number;
  amount: number;
  firstWeek: boolean;
}) {
  const router = useRouter();
  const [justChecked, setJustChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  usePointsEarned((_, label) => {
    if (label === CHECK_IN_LABEL) setJustChecked(true);
  });
  // 뒤로 가기로 돌아와 옛 화면(출석 전)이 보이는데 이 기기에선 오늘 출석이 끝났다면 새로 받는다
  useEffect(() => {
    if (verified && !checkedToday && checkedInHereToday(userId)) router.refresh();
  }, [verified, checkedToday, userId, router]);

  const checked = checkedToday || justChecked;
  const days = checkedToday ? streak : justChecked ? streak + 1 : streak;
  const p = `${amount.toLocaleString("ko-KR")}P`;

  const body = (eyebrow: string, title: string) => (
    <>
      <AppArt name="calendar" className="size-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-baro-blue-600">{eyebrow}</span>
        <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-card bg-white px-5 py-4 text-left active:bg-slate-50";

  if (!verified) {
    return (
      <Link href="/mypage/points" className={cls}>
        {body(firstWeek ? `휴대폰 인증하면 첫 주는 출석마다 최대 ${p}` : `휴대폰 인증하면 출석마다 ${p}`, "출석 포인트 받기")}
      </Link>
    );
  }
  // 출석한 뒤에는 출석 체크 화면(이번 주 도장 · 이번 달 달력)으로(확정안: 홈 출석 단추가 출석 뒤 "출석 달력"으로 가는 줄)
  if (checked) {
    return (
      <Link href="/mypage/attendance" className={cls}>
        {/* 확정안: 첫날도 "1일째 출석 중"(실제 이어 온 날 수) */}
        {body(`${Math.max(days, 1)}일째 출석 중`, "오늘 출석 완료")}
      </Link>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      onClick={() => {
        setBusy(true);
        checkInAction()
          .then(({ granted }) => {
            // 받았으면 알림이 카드를 바꾼다. 0 이면(이미 했음 · 규칙 꺼짐 · 오류) 이 카드가 정하지 않고 서버 값을 새로 받는다
            if (granted > 0) {
              markCheckedInHere(userId);
              announcePoints(granted, CHECK_IN_LABEL);
            } else router.refresh();
          })
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
      className={cn(cls, busy && "opacity-60")}
    >
      {body(busy ? "출석하는 중…" : firstWeek ? `첫 주라 오늘 출석하면 ${p}` : `오늘 출석하면 ${p}`, "오늘 출석하기")}
    </button>
  );
}
