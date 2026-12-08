"use client";

import { Suspense, use, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { checkInAction } from "@/features/points/points-actions";
import { checkedInHereToday, markCheckedInHere } from "@/features/points/points-checkin";
import { announcePoints, CHECK_IN_LABEL, POINTS_EARNED_EVENT } from "@/features/points/points-toast";
import { cn } from "@/lib/utils";

/*
  앱 홈(확정안)에서 누르면 화면이 바뀌는 조각: 조건별 공고 탭 · 출석 카드 · 교육포인트 칸.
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

/** 확정안 "조건별로 둘러보기": 알약 탭 + 공고 다섯 줄 + 탭에 맞춘 "… 더 보기" */
export function HomeJobTabs({ title, tabs }: { title: string; tabs: HomeJobTab[] }) {
  const usable = tabs.filter((t) => !Array.isArray(t.jobs) || t.jobs.length > 0);
  const [tabId, setTabId] = useState(usable[0]?.id);
  const tab = usable.find((t) => t.id === tabId) ?? usable[0];
  if (!tab) return null;
  return (
    <section className="mx-4.5 mb-4 rounded-card bg-white pt-5 pb-5">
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
              "h-11 shrink-0 rounded-full border bg-white px-3.5 text-body-2 whitespace-nowrap",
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
          <JobList key={tab.id} jobs={tab.jobs} />
        ) : (
          <Suspense
            key={tab.id}
            fallback={<p className="px-5 py-10 text-center text-body-2 text-slate-500">맞는 공고를 고르는 중이에요…</p>}
          >
            <PendingJobList jobs={tab.jobs} />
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

function JobList({ jobs }: { jobs: HomeJobRow[] }) {
  return (
    <ul className="ah-swap mt-2 divide-y divide-slate-100 px-5">
      {jobs.map((job) => (
        <li key={job.id}>
          <HomeJobItem job={job} />
        </li>
      ))}
    </ul>
  );
}

function PendingJobList({ jobs }: { jobs: Promise<HomeJobRow[]> }) {
  const list = use(jobs);
  if (list.length === 0) return <p className="px-5 py-10 text-center text-body-2 text-slate-500">아직 더 보여 드릴 맞는 공고가 없어요</p>;
  return <JobList jobs={list} />;
}

/** 공고 한 줄: 제목 / 회사 · 지역 / 급여 / 마감 / 꼬리표 */
function HomeJobItem({ job }: { job: HomeJobRow }) {
  return (
    <Link href={`/jobs/${job.id}`} className="block py-5 active:bg-slate-50">
      <p className="line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</p>
      <p className="mt-2 flex min-w-0 gap-1 text-body-2 whitespace-nowrap text-slate-600">
        <span className="truncate">{job.company}</span>
        {job.location && (
          <span className="shrink-0">
            · <span className="font-medium text-slate-800">{job.location}</span>
          </span>
        )}
      </p>
      <p className="mt-2 flex items-baseline gap-1.5">
        {job.typeLabel && <span className="shrink-0 text-body-2 text-slate-600">{job.typeLabel}</span>}
        <span className="truncate text-body-1 font-semibold text-slate-900">{job.amount}</span>
      </p>
      <p className={cn("mt-0.5 text-body-2 font-medium text-slate-700", job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</p>
      {job.tags.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-body-3">
          {job.tags.map((t) => (
            <span key={t} className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">
              {t}
            </span>
          ))}
        </p>
      )}
    </Link>
  );
}

/** 포인트가 쌓였다는 알림(points-toast)을 듣는다. 홈에 머무는 동안 잔액 · 출석 카드가 바로 바뀌게 */
function usePointsEarned(onEarned: (amount: number, label: string) => void) {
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
export function ActivityStrip({ activity, points }: { activity: number; points: number | null }) {
  const router = useRouter();
  const [added, setAdded] = useState(0);
  usePointsEarned((amount) => {
    if (points === null) return;
    setAdded((a) => a + amount);
    router.refresh();
  });
  const cell = (label: string, value: string, coin = false) => (
    <span>
      <span className="block text-body-3 whitespace-nowrap text-slate-700">{label}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-title-3 font-semibold text-slate-900">
        {coin && <Coin />}
        {value}
      </span>
    </span>
  );
  return (
    <ul className={cn("mt-2 grid", points === null ? "grid-cols-1" : "grid-cols-2")}>
      <li>
        <Link href="/mypage" className="flex min-h-18 items-center justify-between py-3 pr-3 pl-5">
          {cell("최근 7일 구직활동", `${activity.toLocaleString("ko-KR")}번`)}
          <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
        </Link>
      </li>
      {points !== null && (
        <li className="relative before:absolute before:inset-y-4 before:left-0 before:w-px before:bg-slate-200">
          <Link href="/mypage/points" className="flex min-h-18 items-center justify-between py-3 pr-3 pl-5">
            {cell("내 교육포인트", `${(points + added).toLocaleString("ko-KR")}P`, true)}
            <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
          </Link>
        </li>
      )}
    </ul>
  );
}

/**
 * 출석 카드. 출석은 홈을 열면 자동으로 된다(points-checkin). 그 알림을 들으면 "출석 완료"로 바뀌고(화면 데이터는 위 ActivityStrip 이 새로 받는다),
 * 자동 출석이 아직이면 눌러서 바로 출석한다. 휴대폰 인증 전에는 출석 포인트가 쌓이지 않아 인증으로 보낸다.
 * 값은 서버가 준 것이 기준이다. 이 카드가 혼자 "완료"로 정하는 것은 적립 알림을 받았을 때뿐이다.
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
      <Image
        src="/app-home/ic3d-calendar.png"
        alt=""
        width={256}
        height={256}
        aria-hidden
        className="pointer-events-none size-12 shrink-0"
      />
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
  if (checked) {
    return (
      <Link href="/mypage/points" className={cls}>
        {body(days > 1 ? `${days}일째 출석 중` : "오늘 출석했어요", "오늘 출석 완료")}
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
