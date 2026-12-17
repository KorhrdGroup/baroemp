import { cache, type ReactNode, Suspense } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { AppPushNudge } from "@/features/app-shell/app-push-setting";
import { daysLeft, deadlineLabel, shortLocation } from "@/features/jobs/job-card";
import { loadFeaturedTabs, loadHomeJobs } from "@/features/home-draft/load-home-data";
import { getCurrentUser } from "@/lib/auth/session";
import { appJobsHref, appMatchedJobsFilter } from "@/lib/app-shell/app-jobs-view";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { labelWorkType } from "@/lib/labels";
import { getJobBookmarkRepository } from "@/lib/repositories/job-bookmark-repository";
import { splitSalary } from "@/lib/salary";
import { resolveOrganizationLogo } from "@/lib/support/organization-logo";
import { cn } from "@/lib/utils";
import {
  APP_HOME_STEP_IDS,
  getAppHomeProfile,
  loadAppHomeMember,
  loadRegionTabs,
  profileFilled,
} from "@/services/app-home.service";
import { getJobCuration } from "@/services/job-curation.service";
import { getBlockedBusinessIds } from "@/services/employer/blocked-business.service";
import { withoutBlockedBusinesses } from "@/lib/employer/blocked";
import { getPointsBadge, getPointAmounts, getWelcomePointAmount } from "@/services/points.service";
import { POINT_NAME } from "@/lib/points/labels";
import type { CareerProfile, Job, JobCurationResult } from "@/types";
import { ActivityStrip, AttendCard, HomeJobTabs, type HomeJobRow, type HomeJobTab } from "./app-home-parts";
import { CardDuck, duckByDone } from "./app-home-duck";
import { jobTags, readWorkDays, readWorkHours, workTimeText } from "./app-home-rows";
import { AppArt, type AppArtName } from "./app-art";
import { AppFlatArt, type AppFlatArtName } from "./app-template-art";
import { HERO_TITLE, HeroBox, HomeHero } from "./app-home-hero";
import { countAppJobs } from "./app-jobs-data";
import { AppLoginLink } from "./app-login-sheet";
import { GOV24_BENEFITS_URL } from "@/lib/app-shell/support-view";
import { GradeBadge, OrgMark, SupportSourceNote } from "./app-support-parts";
import { getHomeSupportCards } from "@/services/app-support.service";
import { APP_STEPS, APP_STEPS_ALL_DONE, appProfileHref, appStepHref } from "./app-steps";
import { MyCoin } from "./app-my-parts";

/*
  앱 전용 홈 — 확정안(draft/app-home 의 /zz-home/final, 12/7). 모바일웹 홈은 Draft3Home 그대로.
  연회색 바탕 위에 흰 카드를 같은 간격으로 쌓는다. 색은 파랑 하나 + 교육포인트 노란 P 동전, 마감 임박만 빨강.
  - 회원: 오늘의 추천(맞춤 공고 2건) → 다음 할 일(오리) · 구직활동 · 포인트 → 바로가기(직업진단 · 자기소개서 · 상담) → 출석 → 조건별로 둘러보기 → 지원금 → 자격증 → 상담
  - 로그인 전: 지원금 · 직업진단 안내 → 조건별로 둘러보기 → 가입 혜택 → 지원금 → 자격증 → 상담
  공용 공고(새 공고 · 경력 무관 · 마감 임박)는 웹 홈과 같은 읽기(load-home-data, 10분 기억)를 쓴다.

  variant="b": 홈 A/B 테스트의 B안(app-home-b.tsx, lib/experiments/home-ab.ts, 12/11 피드백). A안은 그대로다.
  - 다음 할 일 카드를 오늘의 추천 위로(12/14) · 맨 위 오리 카드(HomeHero)는 로그인 전에만, 대신 가입 카드의 알 칸을 뺀다(오리는 한 화면에 하나) · 오늘의 추천은 출석과 한 카드의 한 줄로 · 가운데 "조건별로 둘러보기" 공고 묶음을 뺀다
  - 위쪽 줄은 검색 대신 글씨 작게 · 크게(app-top-bar)
*/

const LICENSES = ["요양보호사", "사회복지사", "조리사", "간호조무사", "지게차", "전기기사"];
const TAB_SIZE = 5;

export async function AppHome({ variant = "a" }: { variant?: "a" | "b" } = {}) {
  const user = await getCurrentUser();
  const b = variant === "b";
  return (
    // 확정안: 양옆 20px, 넓은 화면(태블릿)에서는 가운데 max-w-xl. ah-tight: 큰 글씨일 때 여백을 줄인다(globals.css, 확정안 12/8)
    <div className="ah-tight mx-auto min-h-full max-w-xl bg-baro-field pt-1">
      {/* 휴대폰 알림을 아직 허용하지 않은 사람에게만 보이는 한 줄 */}
      <div className="px-5">
        <AppPushNudge />
      </div>
      {user ? <MemberSections userId={user.id} name={user.name?.trim() || "회원"} b={b} /> : <GuestSections b={b} />}
      {user ? (
        <Suspense fallback={<CardSkeleton className="mx-5 mb-4 h-66" />}>
          <MemberSupport userId={user.id} />
        </Suspense>
      ) : (
        <SupportIntro />
      )}
      <LicenseSection />
      <ConsultCard />
      {/* 앱에는 웹 푸터가 없어서, 약관 · 회사 정보는 여기서 연다 */}
      <footer className="pt-4 pb-10">
        {/* 누름 영역 44px 이상(스토어 검수 12/11: 18px 높이였다) */}
        <p className="flex items-center justify-center gap-3 text-body-3 font-medium text-slate-500">
          <Link href="/terms" className="inline-flex min-h-11 items-center">이용약관</Link>
          <span aria-hidden>·</span>
          <Link href="/privacy" className="inline-flex min-h-11 items-center font-semibold text-slate-600">
            개인정보처리방침
          </Link>
        </p>
        <p className="mt-1.5 text-center text-caption-1 text-slate-400">한평생그룹 · 사업자등록번호 227-88-03196</p>
      </footer>
    </div>
  );
}

/* ───────── 공고 줄 ───────── */

function toRow(job: Job): HomeJobRow {
  const salary = splitSalary(job);
  const left = daysLeft(job);
  return {
    id: job.id,
    title: job.title,
    company: job.companyName,
    location: shortLocation(job),
    typeLabel: salary.typeLabel,
    amount: salary.amount,
    deadline: deadlineLabel(left),
    urgent: left !== null && left >= 0 && left <= 7,
    // 근무 요일 · 시간은 공고 원문(work_days · work_hours)에서 읽는다(확정안 12/3)
    time: workTimeText(readWorkDays(job.workDays), readWorkHours(job.workHours)),
    tags: jobTags({
      beginner: job.isBeginnerFriendly,
      workTypeLabel: job.workType ? labelWorkType(job.workType) : "",
      companyName: job.companyName,
      jobCategory: job.jobCategory ?? "",
    }),
  };
}

const rows = (jobs: Job[]) => jobs.slice(0, TAB_SIZE).map(toRow);

/** 공용(지역 없이) 탭 재료: 웹 홈과 같은 10분 기억 */
async function loadCommonTabs() {
  const [latest, featured] = await Promise.all([loadHomeJobs(), loadFeaturedTabs()]);
  const pick = (key: string) => featured.find((t) => t.key === key)?.jobs ?? [];
  return {
    latest: latest.items,
    beginner: pick("beginner"),
    closing: pick("closing"),
    care: pick("care"),
  };
}

/* ───────── 로그인 전 ───────── */

async function GuestSections({ b = false }: { b?: boolean }) {
  const common = await loadCommonTabs();
  const tabs: HomeJobTab[] = [
    {
      id: "latest",
      label: "새 공고",
      jobs: rows(common.latest),
      moreHref: "/jobs?sort=latest",
      moreLabel: "새 공고 더 보기",
    },
    {
      id: "beginner",
      label: "경력 무관",
      jobs: rows(common.beginner),
      moreHref: "/jobs?beginner=1&sort=latest",
      moreLabel: "경력 무관 공고 더 보기",
    },
    {
      id: "closing",
      label: "마감 임박",
      jobs: rows(common.closing),
      moreHref: "/jobs?closingSoon=1&sort=deadline",
      moreLabel: "마감 임박 공고 더 보기",
    },
    {
      id: "care",
      label: "요양보호사",
      jobs: rows(common.care),
      moreHref: "/jobs?category=care_worker&sort=latest",
      moreLabel: "요양보호사 공고 더 보기",
    },
  ];
  // 12/10 피드백: 첫 화면에는 "교육포인트 받기" 하나만 둔다(지원금 찾기 카드와 둘이 뜨면 눈이 갈린다). 금액을 못 읽으면(포인트를 껐거나 조회 실패) 전처럼 지원금 카드
  const welcome = (await pointsVisible()) ? await getWelcomePointAmount() : null;
  return (
    <>
      <div className="space-y-4 px-5 pt-1 pb-4">
        {b && <HomeHero />}
        {welcome !== null ? <PointsLead mode="guest" amount={welcome} /> : <GuestStart />}
      </div>
      {!b && <HomeJobTabs title="조건별로 둘러보기" tabs={tabs} signedIn={false} />}
      <div className="px-5 pb-4">
        <JoinCard showPoints={await pointsVisible()} showEgg={!b} />
      </div>
    </>
  );
}

/**
 * 로그인 전 맨 위 카드: 일자리 추천 대신 지원금 찾기 · 직업진단으로 이끈다. 로그인 없이 바로 해 볼 수 있고 결과가 궁금해지는 두 가지.
 * 큰 단추는 지원금 하나(단추가 둘이면 망설인다), 직업진단은 아래 한 줄.
 */
function GuestStart() {
  return (
    <section className="@container rounded-card bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-body-2 font-semibold text-baro-blue-600">처음 오셨나요?</p>
          <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
            받을 수 있는 지원금부터
            <br />
            찾아보세요
          </h1>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">몇 가지 조건만 고르면 찾아 드려요. 약 2~3분 걸려요.</p>
        </div>
        {/* 카드가 19em 보다 좁으면(큰 글씨 · 좁은 휴대폰) 그림을 빼 제목이 서너 줄로 쪼개지지 않게(확정안 TodayPick · 지원금 카드와 같게) */}
        <AppArt name="pouch" priority className="size-18 shrink-0 @max-[19em]:hidden" />
      </div>
      <Link
        href="/benefits"
        className="mt-4 flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white active:bg-baro-blue-600"
      >
        지원금 찾기
        <ArrowRight className="size-5" aria-hidden />
      </Link>
      <Link href="/assessment" className="mt-4 flex items-center gap-3 border-t border-border pt-4">
        <AppArt name="assess" className="size-11 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">나에게 맞는 일이 궁금하다면</span>
          <span className="block text-body-2 text-slate-600">직업진단 받기 · 약 3~5분</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
      </Link>
    </section>
  );
}

/*
  교육포인트 강조 카드(12/10 피드백). 홈 맨 위에 둔다(B안 회원은 다음 할 일 아래, 12/14).
  - guest: 가입하면 받는 포인트 → 가입(로그인 시트)
  - verify: 회원인데 휴대폰 인증 전 → 인증 카드가 있는 내 교육포인트
  - next: 첫 포인트를 받은 뒤 → 희망 조건을 안 적었으면 적기, 적었으면 지원금 찾기. 둘 다 했으면 카드를 두지 않는다(MemberPointsLead)
  금액은 관리자가 바꿀 수 있어 규칙에서 읽은 값을 그대로 쓴다.
*/
export function PointsLead(
  props:
    | { mode: "guest" | "verify"; amount: number }
    | { mode: "next"; balance: number; title: string; cta: string; href: string },
) {
  const n = (v: number) => v.toLocaleString("ko-KR");
  const button = "mt-4 flex h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white active:bg-baro-blue-600";
  const head =
    props.mode === "next"
      ? { eyebrow: `${POINT_NAME} ${n(props.balance)}P를 받았어요`, title: props.title, sub: "" }
      : props.mode === "guest"
        ? {
            eyebrow: "가입 선물",
            title: `${POINT_NAME} ${n(props.amount)}P\n받아 가세요`,
            sub: "가입하고 휴대폰 인증만 하면 바로 드려요. 자격증 발급비에 쓸 수 있어요.",
          }
        : {
            eyebrow: "아직 안 받으셨어요",
            title: `${POINT_NAME} ${n(props.amount)}P\n받아 가세요`,
            sub: "휴대폰 인증만 하면 바로 드려요. 1분이면 끝나요.",
          };
  return (
    <section className="@container rounded-card bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body-2 font-semibold text-baro-blue-600">{head.eyebrow}</p>
          <h2 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep whitespace-pre-line text-slate-900">{head.title}</h2>
          {head.sub && <p className="mt-1.5 text-body-2 break-keep text-slate-700">{head.sub}</p>}
        </div>
        <MyCoin className="mt-1 size-14 text-title-3 @max-[16em]:hidden" />
      </div>
      {props.mode === "next" ? (
        <Link href={props.href} className={button}>
          {props.cta}
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      ) : props.mode === "guest" ? (
        <AppLoginLink href="/signup" className={button}>
          가입하고 {n(props.amount)}P 받기
          <ArrowRight className="size-5" aria-hidden />
        </AppLoginLink>
      ) : (
        <Link href="/mypage/points" className={button}>
          {n(props.amount)}P 받기
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      )}
      {/* 로그인 전 홈은 지원금 카드를 빼고 이 카드만 둔다 → 직업진단으로 가는 줄은 여기에 남긴다(로그인 없이 해 볼 수 있는 것) */}
      {props.mode === "guest" && (
        <Link href="/assessment" className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-4">
          <AppArt name="assess" className="size-11 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-body-1 font-semibold text-slate-900">나에게 맞는 일이 궁금하다면</span>
            <span className="block text-body-2 text-slate-600">직업진단 받기 · 약 3~5분</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
        </Link>
      )}
    </section>
  );
}

/** 가입 혜택 카드: 회원의 다음 할 일 카드와 같은 하늘색 칸 · 둥지 속 알 + 가입하면 생기는 것 + 가입 단추 */
function JoinCard({ showPoints, showEgg }: { showPoints: boolean; showEgg: boolean }) {
  const benefits = [
    {
      art: "job" as AppFlatArtName,
      title: "맞춤 공고",
      why: "희망 지역 · 직종에 맞는 공고를 골라 드려요",
    },
    ...(showPoints
      ? [
          {
            art: "gradcap" as AppFlatArtName,
            title: "교육포인트",
            why: "활동하면 쌓이고, 교육 상담 때 혜택으로 쓸 수 있어요",
          },
        ]
      : []),
    {
      art: "alarm" as AppFlatArtName,
      title: "카카오톡 알림",
      why: "내 조건에 맞는 새 공고를 카톡으로 알려 드려요",
    },
  ];
  return (
    <div className="rounded-card bg-white p-5">
      <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">가입하면 이렇게 도와 드려요</h2>
      {/* B안은 맨 위에 오리가 있어 알을 두지 않는다 */}
      {/* 큰 글씨: 글 칸이 좁아 "할 일을 / 마치면"처럼 쪼개져, 오리 쪽 여백을 겹치지 않는 만큼 줄인다(확정안 12/8) */}
      {showEgg && (
        <div className="relative mt-3 flex min-h-32 items-start overflow-hidden rounded-card bg-[#EEF3FC] p-5 pr-28 [html[data-ah-big]_&]:pr-24">
          <span className="min-w-0 flex-1">
            <span className="block text-body-1 font-semibold break-keep text-slate-900">할 일을 마치면 알이 깨어나요</span>
            <span className="mt-1 block text-body-2 text-balance break-keep text-slate-700">
              직업진단 · 이력서처럼 취업 준비를 할수록 오리가 자라요
            </span>
          </span>
          <CardDuck stage={0} />
        </div>
      )}
      <ul className="mt-5 space-y-4">
        {benefits.map(({ art, title, why }) => (
          <li key={title} className="flex items-start gap-3">
            {/* 12/11: 선 아이콘 칸 → 공고 카드 직종 그림과 같은 3색 그림(바탕 없이) */}
            <AppFlatArt name={art} className="mt-0.5 size-9" />
            <span className="min-w-0">
              <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
              <span className="block text-body-2 break-keep text-slate-700">{why}</span>
            </span>
          </li>
        ))}
      </ul>
      {/* 확정안: 가입 · 로그인은 화면을 넘기지 않고 로그인 시트(네이버 · 카카오 · 이메일)를 띄운다 */}
      <AppLoginLink
        href="/signup"
        className="mt-6 flex h-13 w-full items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900 active:bg-slate-50"
      >
        회원가입하고 시작하기
      </AppLoginLink>
      <p className="mt-3 text-center text-body-2 text-slate-600">
        이미 회원이세요?{" "}
        <AppLoginLink href="/login" className="font-semibold text-slate-900 underline underline-offset-4">
          로그인
        </AppLoginLink>
      </p>
    </div>
  );
}

/* ───────── 회원 ───────── */

/** 맞춤 추천은 무거워(후보 공고 수백 건 + 요건 비교) 한 요청 안에서 한 번만 계산해 오늘의 추천 · 추천 탭이 같이 쓴다 */
const getMatched = cache((userId: string) => getJobCuration(userId, "matched"));

/**
 * 회원 구역. 셋으로 나눠 각자 준비되는 대로 보낸다(Suspense): 다음 할 일 · 출석처럼 가벼운 카드가
 * 무거운 맞춤 추천을 기다리지 않는다. 기다리는 동안은 같은 크기의 빈 카드가 자리를 잡는다.
 */
function MemberSections({ userId, name, b = false }: { userId: string; name: string; b?: boolean }) {
  return (
    <>
      <section className="space-y-4 px-5 pt-1 pb-4">
        {!b && (
          <>
            {/* 교육포인트 강조 카드. 있을 수도 없을 수도 있어 자리를 미리 잡지 않는다. B안은 다음 할 일 아래에 둔다(MemberProgress, 12/14) */}
            <Suspense fallback={null}>
              <MemberPointsLead userId={userId} />
            </Suspense>
            <Suspense fallback={<CardSkeleton className="h-[22rem]" />}>
              <MemberTodayPick userId={userId} name={name} />
            </Suspense>
          </>
        )}
        <Suspense fallback={<CardSkeleton className="h-[26rem]" />}>
          <MemberProgress userId={userId} b={b} />
        </Suspense>
      </section>
      {!b && (
        <Suspense fallback={<CardSkeleton className="mx-5 mb-4 h-[30rem]" />}>
          <MemberJobTabs userId={userId} />
        </Suspense>
      )}
    </>
  );
}

function CardSkeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-card bg-white", className)} />;
}

/** 오늘의 추천 단추 · 추천 탭 더 보기가 여는 목록: 희망 직종 + 추천순(확정안 c · s=rec). 지역은 목록 기본(희망 지역) */
/** ms 안에 끝나면 그 값, 아니면 null(느린 세기를 기다리지 않는다) */
function withinMs<T>(p: Promise<T | null>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/**
 * 맞는 공고 건수를 조건별로 5분 기억한다(이 서버 안에서만). 세기는 취소할 수 없어 1.5초를 넘겨도 끝까지 도는데,
 * 같은 조건(같은 지역 · 직종)의 회원이 홈을 열 때마다 다시 세지 않게(12/9 리뷰). 실패한 세기는 기억하지 않는다.
 */
const COUNT_TTL_MS = 5 * 60 * 1000;
const countMemo = new Map<string, { at: number; value: Promise<number | null> }>();
function countMatched(filter: Parameters<typeof countAppJobs>[0]): Promise<number | null> {
  const key = JSON.stringify(filter);
  const hit = countMemo.get(key);
  if (hit && Date.now() - hit.at < COUNT_TTL_MS) return hit.value;
  const value = countAppJobs(filter).catch(() => {
    countMemo.delete(key);
    return null;
  });
  if (countMemo.size > 500) countMemo.clear();
  countMemo.set(key, { at: Date.now(), value });
  return value;
}

const matchedFilterOf = (profile: CareerProfile | null) => appMatchedJobsFilter(profile?.desiredJobCategories, profile?.region);

async function MemberTodayPick({ userId, name }: { userId: string; name: string }) {
  const matchedPromise = getMatched(userId);
  const profile = await getAppHomeProfile(userId);
  const filter = matchedFilterOf(profile);
  // 단추 건수는 열리는 목록과 같은 조건으로 센다(맞춤 추천 8건과 목록 건수가 어긋나지 않게). 맞춤 추천과 함께 출발, 못 세면 숫자 없이
  const canMatch = Boolean(profile?.region || (profile?.desiredJobCategories ?? []).length);
  // 세기는 오래 걸릴 수 있다(지역만 있으면 그 지역 공고 전체) — 1.5초 안에 못 세면 숫자 없이 카드를 먼저 그린다(홈 맨 위 카드가 늦지 않게)
  const counted = canMatch ? withinMs(countMatched(filter), 1500) : Promise.resolve(null);
  const [matched, total, lead] = await Promise.all([matchedPromise, counted, getPointsLead(userId)]);
  // 희망 조건을 안 적은 사람의 이 카드는 "희망 지역 · 직종 고르기" 안내뿐이다. 위에 교육포인트 카드(받기 · 내 정보 입력하기)가 있으면
  // 큰 안내가 둘이 되어 눈이 갈린다 → 포인트 카드만 둔다(12/10). 희망 조건을 적어 맞춤 공고가 나오는 사람에게는 그대로 보여 준다.
  if ((lead?.kind === "verify" || lead?.kind === "profile") && !profileFilled(profile)) return null;
  return (
    <TodayPick
      name={name}
      result={matched}
      hasProfile={profileFilled(profile)}
      moreHref={appJobsHref(filter, profile?.region)}
      moreTotal={total}
    />
  );
}

/**
 * B안의 오늘의 추천(12/14): 다음 할 일보다 힘을 빼려고 출석과 한 카드 안의 한 줄로. 숫자는 눌러서 열리는 목록의 건수 하나만 쓴다
 * (맞춤 추천 8건을 따로 적지 않아 무거운 맞춤 추천도 부르지 않는다).
 */
async function MemberTodayRow({ userId }: { userId: string }) {
  const [profile, lead] = await Promise.all([getAppHomeProfile(userId), getPointsLead(userId)]);
  // 위 교육포인트 카드가 같은 안내(내 정보 입력)를 하면 두지 않는다(MemberTodayPick 과 같다)
  if ((lead?.kind === "verify" || lead?.kind === "profile") && !profileFilled(profile)) return null;
  const canMatch = Boolean(profile?.region || (profile?.desiredJobCategories ?? []).length);
  const filter = matchedFilterOf(profile);
  const total = canMatch ? await withinMs(countMatched(filter), 1500) : null;
  const row = !canMatch
    ? { title: "희망 지역 · 직종 고르기", href: appProfileHref(profileFilled(profile)) }
    : total === 0
      ? { title: "일자리 둘러보기", href: "/jobs" }
      : {
          title: total === null ? "맞는 공고 모두 보기" : `맞는 공고 ${total.toLocaleString("ko-KR")}건 보기`,
          href: appJobsHref(filter, profile?.region),
        };
  return (
    <Link href={row.href} className="flex items-center gap-3 rounded-card bg-white px-5 py-4 active:bg-slate-50">
      <AppArt name="briefcase" className="size-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-baro-blue-600">오늘의 추천</span>
        <span className="block text-body-1 font-semibold break-keep text-slate-900">{row.title}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </Link>
  );
}

/** 강조 카드와 다음 할 일 카드가 같은 조회를 두 번 하지 않게 한 요청 안에서 한 번만 읽는다 */
const getMember = cache((userId: string, withPoints: boolean) => loadAppHomeMember(userId, withPoints));
const getBadge = cache((userId: string) => getPointsBadge(userId));

/**
 * 홈 교육포인트 강조 카드가 무엇을 보여 줄지(한 요청 안에서 한 번만 정한다).
 * verify = 휴대폰 인증 전, profile = 첫 포인트를 받았고 희망 조건을 아직 안 적음, support = 희망 조건은 적었고 지원금 찾기를 아직 안 함.
 */
type PointsLeadKind =
  | { kind: "verify"; amount: number }
  | { kind: "profile" | "support"; balance: number }
  | null;
const getPointsLead = cache(async (userId: string): Promise<PointsLeadKind> => {
  if (!(await pointsVisible())) return null;
  const [badge, data] = await Promise.all([getBadge(userId), getMember(userId, true)]);
  if (!badge) return null;
  if (!badge.verified) {
    const amount = await getWelcomePointAmount();
    return amount === null ? null : { kind: "verify", amount };
  }
  // 받은 포인트가 없으면(다 썼거나 재가입이라 축하 포인트가 없던 경우) "받았어요" 카드는 어색해 두지 않는다
  if (badge.balance <= 0) return null;
  if (!data.steps.profile) return { kind: "profile", balance: badge.balance };
  if (!data.steps.support) return { kind: "support", balance: badge.balance };
  return null;
});

async function MemberPointsLead({ userId }: { userId: string }) {
  const [lead, profile] = await Promise.all([getPointsLead(userId), getAppHomeProfile(userId)]);
  if (!lead) return null;
  if (lead.kind === "verify") return <PointsLead mode="verify" amount={lead.amount} />;
  if (lead.kind === "profile") {
    return (
      <PointsLead
        mode="next"
        balance={lead.balance}
        title="내 정보를 적으면 맞는 공고를 골라 드려요"
        cta="내 정보 입력하기"
        href={appProfileHref(profileFilled(profile))}
      />
    );
  }
  return <PointsLead mode="next" balance={lead.balance} title="받을 수 있는 지원금도 확인해 보세요" cta="지원금 확인하기" href="/benefits" />;
}

/** 다음 할 일 단계 가운데 끝내면 교육포인트를 주는 것(point_rules 의 reason). 지원금 찾기 · 첨삭은 포인트가 없다 */
const STEP_POINT_REASON: Partial<Record<(typeof APP_HOME_STEP_IDS)[number], "profile" | "assessment" | "resume">> = {
  profile: "profile",
  assessment: "assessment",
  resume: "resume",
};

async function MemberProgress({ userId, b }: { userId: string; b: boolean }) {
  const showPoints = await pointsVisible();
  const [data, badge, profile, amounts] = await Promise.all([
    getMember(userId, showPoints),
    showPoints ? getBadge(userId) : Promise.resolve(null),
    getAppHomeProfile(userId),
    showPoints ? getPointAmounts() : Promise.resolve(null),
  ]);
  const doneCount = APP_HOME_STEP_IDS.filter((id) => data.steps[id]).length;
  const nextId = APP_HOME_STEP_IDS.find((id) => !data.steps[id]);
  // 단계 문구 · 가는 곳은 앱 마이와 같은 것(app-steps). 희망 조건은 처음이면 첫 설정 화면, 적어 둔 게 있으면 고치는 화면
  const next = nextId ? { ...APP_STEPS[nextId], href: appStepHref(nextId, profileFilled(profile)) } : APP_STEPS_ALL_DONE;
  const total = APP_HOME_STEP_IDS.length;
  const attendance = data.attendance;
  // 12/10 피드백: 안 해도 다 볼 수 있어 굳이 할 이유가 없다 → 이 단계를 끝내면 받는 교육포인트를 적는다(포인트를 주는 단계만).
  // 휴대폰 인증 전에 끝낸 일도 인증하면 그때 한꺼번에 쌓인다(syncOneTimePoints) — 인증 전이면 그렇게 적는다
  const reason = nextId ? STEP_POINT_REASON[nextId] : undefined;
  const reward = badge && reason ? (amounts?.[reason] ?? null) : null;
  // 출석 규칙을 꺼 두었으면(금액 0) 카드를 두지 않는다
  const attend = attendance && attendance.amount > 0 && (
    <AttendCard
      key={`${attendance.checkedToday}-${attendance.streak}`}
      userId={userId}
      verified={attendance.verified}
      checkedToday={attendance.checkedToday}
      streak={attendance.streak}
      amount={attendance.amount}
      firstWeek={attendance.firstWeek}
    />
  );

  return (
    <>
      <div className="rounded-card bg-white pt-5 pb-3">
        <div className="px-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">다음 할 일</h2>
            <p className="text-body-3 text-slate-600">
              {!nextId ? `${total}단계 모두 했어요` : doneCount ? `${total}단계 중 ${doneCount}단계 했어요` : `모두 ${total}단계`}
            </p>
          </div>
          {/* 막대는 마친 수만큼 왼쪽부터 채운다(단계를 건너뛰어 마쳐도 "5단계 중 3단계"와 칸 수가 맞게, 12/8) */}
          <ol aria-hidden className="mt-3 flex gap-1">
            {APP_HOME_STEP_IDS.map((id, k) => (
              <li
                key={id}
                className={cn("h-1.5 flex-1 rounded-full transition-colors duration-500", k < doneCount ? "bg-baro-blue" : "bg-slate-200")}
              />
            ))}
          </ol>
          {b ? (
            // B안(12/14): 로그인 전 맨 위 오리 카드와 같은 상자
            <div className="mt-3">
              <HeroBox
                href={next.href}
                eyebrow={!nextId ? "축하해요" : doneCount ? "잘하고 있어요" : "먼저 해 볼까요?"}
                cta={
                  !nextId
                    ? "맞는 공고 보기"
                    : reward !== null
                      ? `${badge?.verified ? "끝내면" : "끝내고 인증하면"} ${reward.toLocaleString("ko-KR")}P`
                      : "시작하기"
                }
                stage={duckByDone(doneCount)}
              >
                <span className={HERO_TITLE}>
                  {nextId === "review" ? (
                    <>
                      이력서
                      <br />
                      첨삭 받기
                    </>
                  ) : (
                    next.label
                  )}
                </span>
              </HeroBox>
            </div>
          ) : (
            <Link
              href={next.href}
              className="relative mt-3 flex min-h-32 items-start rounded-card bg-[#EEF3FC] p-5 pr-28 active:bg-[#E3EBFA] [html[data-ah-big]_&]:pr-24"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-body-1 font-semibold break-keep text-slate-900">{next.label}</span>
                <span className="mt-1 block text-body-2 text-balance break-keep text-slate-700">{next.why}</span>
                {reward !== null && (
                  <span className="mt-2.5 flex items-center gap-1.5 text-body-2 font-semibold break-keep text-baro-blue-600">
                    <MyCoin className="size-5 text-[0.6875rem]" />
                    {badge?.verified ? "끝내면" : "끝내고 인증하면"} {reward.toLocaleString("ko-KR")}P
                  </span>
                )}
              </span>
              <CardDuck stage={duckByDone(doneCount)} />
            </Link>
          )}
        </div>
        {/* key: 새 잔액을 받으면 새로 그려 화면에서 더해 둔 값을 지운다 */}
        <ActivityStrip key={badge?.balance ?? -1} activity={data.recentActivity} points={badge ? badge.balance : null} />
      </div>

      {/* B안(12/14): 매일 보는 오늘의 추천 · 출석을 한 카드 두 줄로. 가운데 줄은 두 줄이 다 있을 때만 생긴다 */}
      {b ? (
        <>
          <Suspense fallback={null}>
            <MemberPointsLead userId={userId} />
          </Suspense>
          <div className="overflow-hidden rounded-card bg-white empty:hidden [&>*+*]:relative [&>*+*]:before:absolute [&>*+*]:before:inset-x-5 [&>*+*]:before:top-0 [&>*+*]:before:h-px [&>*+*]:before:bg-border">
            <Suspense fallback={<div aria-hidden className="h-20" />}>
              <MemberTodayRow userId={userId} />
            </Suspense>
            {attend}
          </div>
          <ServiceGrid />
        </>
      ) : (
        <>
          <ServiceGrid />
          {attend}
        </>
      )}
    </>
  );
}

/**
 * 회원 바로가기(12/8). 확정안에서 바로가기를 빼자 직업진단 · 자기소개서는 다음 할 일 차례가 아니면 홈에서 들어갈 길이 없어져,
 * 하단 탭(일자리 · 지원금 · 이력서)에 없는 셋만 한 줄로 다음 할 일 아래에 둔다. 6칸은 탭과 겹치고 위 오리 카드와 그림이 몰려 과했다.
 */
const SERVICES: { label: string; href: string; art: AppArtName }[] = [
  { label: "직업진단", href: "/assessment", art: "assess" },
  { label: "자기소개서", href: "/cover-letter", art: "send" },
  { label: "취업 상담", href: "/consulting", art: "headset" },
];

function ServiceGrid() {
  return (
    <ul className="grid grid-cols-3 rounded-card bg-white px-2 py-3">
      {SERVICES.map((s) => (
        <li key={s.href}>
          <Link href={s.href} className="flex flex-col items-center gap-1.5 py-2 active:opacity-70">
            <AppArt name={s.art} className="size-12" />
            <span className="text-body-2 font-medium break-keep text-slate-800">{s.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * 조건별로 둘러보기(회원). 희망 지역이 있으면 그 지역 안 공고만 보인다. 그 지역에 없는 탭은 빼고 전국 공고로 채우지 않는다
 * (일자리 찾기 "더 보기"도 희망 지역으로 열려, 전국 공고를 보여 주면 더 보기 결과와 달라진다). 지역이 없으면 공용 목록.
 * 위 오늘의 추천과 겹치지 않게 "내 지역"부터 열고 "추천"은 맨 뒤로, 추천 탭엔 카드에 이미 보인 2건을 뺀다.
 */
async function MemberJobTabs({ userId }: { userId: string }) {
  // 추천 탭은 맞춤 추천이 끝나기를 기다리지 않고 진행 중인 채로 넘긴다(그 탭만 화면에서 기다림). 지역 · 공용 목록은 함께 출발
  const matchedRows = getMatched(userId)
    .then((m) => rows(m.items.map((i) => i.job).slice(2)))
    .catch(() => [] as HomeJobRow[]);
  const profile = await getAppHomeProfile(userId);
  const [regional, commonAll, savedIds, blocked] = await Promise.all([
    loadRegionTabs(profile),
    loadCommonTabs(),
    // 공고 줄 별(찜)을 켠 채로 보이게. 못 읽으면 모두 꺼진 별로(찜 누르기는 그대로 된다)
    getJobBookmarkRepository()
      .findAllByUser(userId)
      .then((list) => list.map((b) => b.jobId))
      .catch(() => [] as string[]),
    // 차단한 사장님의 공고는 탭에서 뺀다(설계 4-2). 추천 탭 · 오늘의 추천은 맞춤 추천(job-curation)이 이미 뺀다
    getBlockedBusinessIds(userId),
  ]);
  const common = regional ? null : commonAll;
  const tabRows = (jobs: Job[]) => rows(withoutBlockedBusinesses(jobs, blocked));
  const tabs: HomeJobTab[] = [
    regional
      ? { id: "region", label: "내 지역", jobs: tabRows(regional.latest), moreHref: "/jobs?sort=latest", moreLabel: "내 지역 공고 더 보기" }
      : { id: "latest", label: "새 공고", jobs: tabRows(common?.latest ?? []), moreHref: "/jobs?sort=latest", moreLabel: "새 공고 더 보기" },
    {
      id: "beginner",
      label: "경력 무관",
      jobs: tabRows(regional ? regional.beginner : (common?.beginner ?? [])),
      moreHref: "/jobs?beginner=1&sort=latest",
      moreLabel: "경력 무관 공고 더 보기",
    },
    {
      id: "closing",
      label: "마감 임박",
      jobs: tabRows(regional ? regional.closing : (common?.closing ?? [])),
      moreHref: "/jobs?closingSoon=1&sort=deadline",
      moreLabel: "마감 임박 공고 더 보기",
    },
    {
      id: "matched",
      label: "추천",
      jobs: matchedRows,
      moreHref: appJobsHref(matchedFilterOf(profile), profile?.region),
      moreLabel: "맞는 공고 더 보기",
    },
  ];
  return <HomeJobTabs title="조건별로 둘러보기" tabs={tabs} signedIn viewerId={userId} savedIds={savedIds} />;
}

/** 오늘의 추천: 맞춤 공고 2건을 카드 안에 바로 두고, 큰 단추로 전체 추천으로 보낸다. 희망 조건이 없으면 조건 고르기로 */
function TodayPick({
  name,
  result,
  hasProfile,
  moreHref,
  moreTotal,
}: {
  name: string;
  result: JobCurationResult;
  hasProfile: boolean;
  /** 희망 직종 + 추천순 목록 주소 */
  moreHref: string;
  /** 그 목록의 건수(못 세면 null) */
  moreTotal: number | null;
}) {
  const jobs = result.items.map((i) => i.job);
  const top = jobs.slice(0, 2);
  const needsProfile = result.state === "NEEDS_PROFILE";
  return (
    <section className="@container rounded-card bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-body-2 font-semibold text-baro-blue-600">오늘의 추천</p>
          <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
            {jobs.length > 0 ? (
              <>
                {name}님께 맞는
                <br />
                공고 {jobs.length}건이 왔어요
              </>
            ) : needsProfile ? (
              <>
                희망 지역 · 직종을 적으면
                <br />
                맞는 공고를 골라 드려요
              </>
            ) : (
              <>
                {name}님께 맞는 새 공고를
                <br />
                기다리고 있어요
              </>
            )}
          </h1>
        </div>
        {/* 카드가 19em 보다 좁으면(큰 글씨 · 좁은 휴대폰) 그림을 빼 제목이 셋째 줄로 떨어지지 않게 */}
        <AppArt name="briefcase" priority className="size-18 shrink-0 @max-[19em]:hidden" />
      </div>
      {top.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {top.map((job) => {
            const salary = splitSalary(job);
            const location = shortLocation(job);
            return (
              <li key={job.id}>
                <Link href={`/jobs/${job.id}`} className="flex items-center gap-3 py-3.5 active:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</span>
                    {/* 급여가 "10,32…"로 잘리지 않게 자르지 않고 줄을 바꾼다. 바꿀 땐 " · " 에서만("시급 / 10,320원"처럼 갈라지지 않게).
                        큰 글씨는 지역 · 급여를 두 줄로 나누고 줄 끝에 매달리던 "·"는 뺀다(확정안 12/8) */}
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
                      {location && (
                        <>
                          <span className="whitespace-nowrap [html[data-ah-big]_&]:block">{location}</span>
                          <span className="[html[data-ah-big]_&]:hidden"> · </span>
                        </>
                      )}
                      <span className="whitespace-nowrap">
                        {salary.typeLabel && `${salary.typeLabel} `}
                        <span className="font-semibold text-slate-900">{salary.amount}</span>
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Link
        href={needsProfile ? (hasProfile ? "/mypage/profile" : "/onboarding/profile") : jobs.length > 0 ? moreHref : "/jobs"}
        className="mt-4 flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white active:bg-baro-blue-600"
      >
        {jobs.length > 0
          ? moreTotal !== null && moreTotal > 0
            ? `맞는 공고 ${moreTotal.toLocaleString("ko-KR")}건 모두 보기`
            : "맞는 공고 모두 보기"
          : needsProfile
            ? "희망 지역 · 직종 고르기"
            : "일자리 둘러보기"}
        <ArrowRight className="size-5" aria-hidden />
      </Link>
    </section>
  );
}

/* ───────── 공통 아래 구역 ───────── */

/**
 * 소개 카드: 아직 지원금 찾기를 안 한 사람에게 "이런 지원금이 있어요"로 보여 준다(12/14). 받을 수 있다고 말하지 않고 누가 받는지를 함께 적는다.
 * 모두 운영 support_programs 에 있는 전국 · 개인 대상 제도이고, 금액 · 대상은 그 원문에서 확인했다(12/14). 사업주 대상 · 없어진 제도는 넣지 않는다.
 */
const SUPPORT_INTRO = [
  { id: "1b398b52-c7e7-43a6-8fd4-53dc70271027", title: "국민내일배움카드", org: "고용노동부", who: "직업훈련을 받고 싶은 분", amount: "최대 500만원" },
  { id: "2014867b-0438-449a-9f23-574aec7c2ac2", title: "국민취업지원제도", org: "고용노동부", who: "소득이 적은 69세 이하 구직자", amount: "월 최대 100만원" },
  { id: "e89d5c50-a855-4fa6-8039-32a7e10aaa54", title: "구직급여(실업급여)", org: "고용노동부", who: "회사 사정 등으로 일을 그만둔 분", amount: "평균임금의 60%" },
  { id: "77f6835b-0d9e-4ec5-b1c5-a522d60e1af6", title: "중장년내일센터", org: "고용노동부", who: "40세 이상 구직자 · 재직자", amount: "경력 상담 · 재취업 지원" },
];

/** 지원금 찾기를 마친 회원은 자기 결과(가능성 높음 · 있음)를, 나머지는 소개 카드를 본다 */
async function MemberSupport({ userId }: { userId: string }) {
  const found = await getHomeSupportCards(userId).catch(() => null);
  if (!found?.length) return <SupportIntro searched={found !== null} />;
  return (
    <SupportShell title="받을 가능성 있는 지원금">
      {found.map((c) => (
        <li key={c.id} className="w-72 max-w-full shrink-0">
          <Link href={`/benefits/${c.id}`} className="flex h-full min-h-44 flex-col rounded-card border border-border p-5 active:bg-slate-50">
            <OrgMark name={c.orgName} logo={c.logo} />
            <span className="mt-3 line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{c.title}</span>
            <span className="mt-auto flex items-center justify-between gap-2 pt-3">
              {c.grade && <GradeBadge grade={c.grade} />}
              <span className="min-w-0 truncate text-body-3 text-slate-600">{c.period}</span>
            </span>
          </Link>
        </li>
      ))}
    </SupportShell>
  );
}

/** searched: 지원금 찾기를 했지만 맞는 제도가 없던 회원. 질문부터 다시 하지 않고 결과 화면(조건 바꿔서 다시 찾기)으로 보낸다 */
function SupportIntro({ searched = false }: { searched?: boolean }) {
  return (
    <SupportShell
      title="이런 지원금이 있어요"
      footer={
        <AppLoginLink
          href={searched ? "/benefits" : "/benefits?start=1"}
          reason="support"
          next="/benefits?start=1"
          className="mx-5 mt-4 flex min-h-13 items-center justify-center gap-1 rounded-xl bg-slate-100 px-4 py-2 text-center text-body-1 font-semibold break-keep text-slate-800 active:bg-slate-200"
        >
          {searched ? "조건 바꿔서 다시 찾기" : "내게 맞는 지원금 찾기"}
          <ChevronRight className="size-5 shrink-0" aria-hidden />
        </AppLoginLink>
      }
    >
      {SUPPORT_INTRO.map((s, i) => {
        const href = `/benefits/${s.id}`;
        const lead = i === 0;
        return (
          <li key={s.id} className="w-72 max-w-full shrink-0">
            {/* 손님은 상세 대신 로그인 시트(확정안 outside.tsx supportDetail), 로그인하면 그 상세로 */}
            <AppLoginLink
              href={href}
              reason="supportDetail"
              next={href}
              className={cn("relative flex h-full min-h-44 flex-col overflow-hidden rounded-card p-5", lead ? "bg-baro-blue-50" : "border border-border")}
            >
              {lead && <AppArt name="learncard" className="absolute right-3 bottom-3 size-24 [html[data-ah-big]_&]:size-15" />}
              <OrgMark name={s.org} logo={resolveOrganizationLogo(s.org)} />
              <span className="relative mt-3 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{s.title}</span>
              <span className="relative mt-0.5 text-body-2 break-keep text-slate-600">{s.who}</span>
              <span className="relative mt-auto pt-3 text-title-3 font-semibold break-keep text-slate-900">
                <AmountText amount={s.amount} />
              </span>
            </AppLoginLink>
          </li>
        );
      })}
    </SupportShell>
  );
}

function SupportShell({ title, footer, children }: { title: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="mx-5 mb-4 overflow-hidden rounded-card bg-white pt-4 pb-5">
      <div className="flex items-center justify-between px-5">
        <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">{title}</h2>
        <Link href="/benefits" className="flex h-11 shrink-0 items-center gap-0.5 text-body-2 font-medium text-slate-700">
          더 보기
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <ul className="scrollbar-hidden mt-2 flex gap-3 overflow-x-auto px-5">{children}</ul>
      {footer}
      {/* 기관 로고가 나오는 첫 화면이라 여기에도 출처 · 정부 기관이 아님을 적는다(구글 플레이 12-17 반려) */}
      <SupportSourceNote url={GOV24_BENEFITS_URL} label="출처: 정부24 (www.gov.kr)" className="mt-4 px-5" />
    </section>
  );
}

/* 금액 글에서 핵심만 파랗게(웹 support-bento 와 같은 규칙): "최대 195만원" → 195만원, "교육비 전액" → 전액 */
const KEY_PART = /(\d[\d,]*만원|\d+%|전액|무료)/;

function AmountText({ amount }: { amount: string }) {
  const [before, key, after] = amount.split(KEY_PART);
  if (key === undefined) return amount;
  return (
    <>
      {before}
      <span className="text-baro-blue">{key}</span>
      {after}
    </>
  );
}

function LicenseSection() {
  return (
    <section className="mx-5 mb-4 rounded-card bg-white p-5">
      <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">가진 자격증으로 찾기</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {LICENSES.map((l) => (
          <li key={l}>
            <Link
              href={`/jobs?keyword=${encodeURIComponent(l)}`}
              className="flex h-11 items-center rounded-full border border-slate-300 px-4 text-body-2 font-medium text-slate-800 active:bg-slate-50"
            >
              {l}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ConsultCard() {
  return (
    <div className="px-5">
      <Link href="/consulting" className="flex items-center gap-4 rounded-card bg-white p-5 active:bg-slate-50">
        <AppArt name="headset" className="size-12 shrink-0" />
        {/* 위 작은 파란 글씨에 무엇인지, 아래 굵은 글씨에 왜 하는지. 앱 상담은 무료(12/8 사용자 결정) */}
        <span className="min-w-0 flex-1">
          <span className="block text-body-3 font-semibold text-baro-blue-600">무료 1:1 취업 상담</span>
          <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">
            <span className="whitespace-nowrap">혼자 찾기 어렵다면</span> 담당자가 같이 찾아 드려요
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate-600" aria-hidden />
      </Link>
    </div>
  );
}
