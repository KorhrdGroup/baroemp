"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bell, Briefcase, ChevronRight, GraduationCap, MessageCircle, Search } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { ServiceIcon } from "@/features/home-draft/service-icons";
import { SUPPORT_HIGHLIGHTS } from "@/features/home-draft/support-highlights-data";
import { resolveOrganizationLogo } from "@/lib/support/organization-logo";
import { cn } from "@/lib/utils";
import { ActivityStrip, POINTS, STEPS, STREAK } from "./activity";
import { useCharStyle } from "./char-style";
import { Art, FinalDuck, duckBySteps, type ArtName } from "./duck";
import { zzUrl } from "./categories";
import { nearFirst, type Row } from "./data";
import { aTabs, byTab } from "./lists";
import { jobName, useStoredWish, wishJobs } from "./onboarding";
import { JobItem, TabBar } from "./parts";
import { CHECK_IN, checkIn, completeStep, useCheckedIn, useEarned, useStepsDone } from "./toast";
import { TodayPick, UseSheet } from "./variant-b";
import { useSpent } from "./points-use";
import { useUnreadCount } from "./notifications";

const SERVICES = [
  { id: "jobs", label: "일자리 찾기", href: "" },
  { id: "assessment", label: "직업진단", href: "/assessment" },
  { id: "resume", label: "이력서 첨삭", href: "/resume" },
  { id: "coverLetter", label: "자기소개서", href: "/cover-letter" },
  { id: "support", label: "지원금 찾기", href: "/support" },
  { id: "consulting", label: "취업 상담", href: "/consulting" },
];

/** 확정안에서 맞춤 일자리 탭의 "더 보기"가 여는 B 목록 조건. B 목록엔 탭이 없어 가장 가까운 조건으로 옮긴다 */
const FINAL_TAB: Record<string, Record<string, string>> = { rec: { s: "rec" }, near: { s: "near" }, part: { w: "파트타임" }, public: { p: "1" } };

/** 확정안 예시 잔액을 3만P대로(12,600P → 32,600P, 12/4). 쓰는 곳 시트에서 1만P 단위 −/+ 를 써 볼 수 있게. A · B · C 는 그대로 */
export const FINAL_EXTRA_POINTS = 20_000;

const LICENSES = ["요양보호사", "사회복지사", "조리사", "간호조무사", "지게차", "전기기사"];

/**
 * A. 지금 바로취업 고도화. 지금 홈에 있는 것(검색 · 서비스 여섯 · 공고 · 지원금 · 자격증 · 상담)을 지키고 다듬었다.
 * - 남색 머리판 · 문구 · 인기 검색어를 걷고 검색 칸 하나만 맨 위에
 * - 지금 홈 차례 그대로: 서비스 여섯 → 다음 할 일 → 구직활동 · 출석 → 맞춤 공고 5건 → 지원금 → 자격증 → 상담.
 *   맞춤 공고를 검색 아래로 올려 봤다가(12/2) 사용자 판단으로 되돌렸다. 상황별 서비스는 서비스 여섯과 겹쳐 뺐다
 * - 다음 할 일(12/2): 기록만 보여 주던 자리에 지금 할 한 가지를. 서비스 여섯이 따로 놀지 않고 차례로 이어지게
 *
 * 확정안(v = "final", 12/4): 이 홈에 B 의 오늘의 추천 카드를 다음 할 일 위에 한 구역으로 묶었다.
 * 공고 목록은 B, 지도는 C, 상세는 B 로 이어진다. 그래서 목록으로 가는 링크는 B 목록의 조건(s · w · p · q)으로 바꿔 건다.
 */
export function VariantA({ v = "a", isNew, matched, jobs }: { v?: string; isNew: boolean; matched: Row[]; jobs: Row[] }) {
  const fin = v === "final";
  // 확정안 회원(12/4): 위 오늘의 추천과 겹치지 않게 "집 근처"부터 열고 "추천"은 맨 뒤로, 추천 탭엔 카드에 이미 보인 2건을 뺀다.
  // 처음 온 사람은 오늘의 추천에 공고가 없어 겹칠 일이 없으니 A 그대로.
  const finMember = fin && !isNew;
  const tabs = finMember ? [...aTabs(isNew).slice(1), aTabs(isNew)[0]] : aTabs(isNew);
  const [tab, setTab] = useState(tabs[0].id);
  // 회원의 추천 = 희망 지역 · 직종에 맞춘 5건. 집 근처는 가까운 순.
  const matchedTab = tab === "rec" && !isNew;
  // 확정안 로그인 전(12/7): 첫 설정에서 고른 조건이 있으면 일자리 구역을 그 조건 공고로(맨 위 카드는 지원금 · 직업진단 안내라)
  const storedWish = useStoredWish();
  const wish = fin && isNew ? storedWish : null;
  const pool = wish ? wishJobs(jobs, wish).rows : jobs;
  // 확정안 종(12/7): 알림함으로, 안 읽은 알림이 있으면 점
  const unread = useUnreadCount(fin ? [...matched, ...jobs] : []);
  const shown = matchedTab ? (finMember ? matched.slice(2) : matched) : (tab === "near" ? nearFirst(byTab(pool, tab)) : byTab(pool, tab, isNew)).slice(0, 5);
  const checked = useCheckedIn();
  const earned = useEarned();
  const [useSheet, setUseSheet] = useState(false);
  const spent = useSpent();
  const points = POINTS + earned + (fin ? FINAL_EXTRA_POINTS - spent : 0);

  const activity = (
    <ActivityStrip
      isNew={isNew}
      from={v}
      points={points}
      onPoints={fin ? () => setUseSheet(true) : undefined}
      className="mt-2"
      // 확정안은 출석을 카드 맨 아래 한 줄 단추로 내린다(12/4): 교육포인트 › 와 붙어 헷갈렸다
      action={
        fin ? undefined : (
        <button
          type="button"
          onClick={checkIn}
          disabled={checked}
          aria-label={checked ? `오늘 출석 완료, ${STREAK + 1}일째` : `오늘 출석하고 교육포인트 받기${STREAK ? `, ${STREAK}일째` : ""}`}
          className="h-11 shrink-0 rounded-full border border-slate-800 px-4 text-body-2 font-semibold whitespace-nowrap text-slate-900 disabled:border-slate-300 disabled:font-medium disabled:text-slate-500"
        >
          {checked ? `${STREAK + 1}일째` : "출석"}
        </button>
        )
      }
    />
  );

  return (
    // 확정안(12/7 고워크 참고): 맨 아래까지 연회색 바탕에 흰 카드를 같은 간격으로 쌓는다. 색은 파랑 하나 + 노란 P 동전
    <div className={cn("mx-auto max-w-xl pt-[env(safe-area-inset-top)]", fin ? "bg-baro-field zz-tight" : "bg-white")}>
      <header className={cn("flex h-14 items-center justify-between pr-2 pl-5", fin && "bg-baro-field")}>
        <Logo height={18} priority />
        {isNew ? (
          <Link href="/login" className="flex h-12 items-center px-3 text-body-2 font-medium text-slate-800">
            로그인
          </Link>
        ) : (
          <Link
            href={fin ? "/zz-home/final/notifications" : "/mypage"}
            aria-label={fin && unread ? `알림, 안 읽은 알림 ${unread}개` : "알림"}
            className="relative flex size-12 items-center justify-center text-slate-800"
          >
            <Bell className="size-6" aria-hidden />
            {fin && unread > 0 && <span className="absolute top-2.5 right-2.5 size-2.5 rounded-full border-2 border-baro-field bg-baro-blue" />}
          </Link>
        )}
      </header>

      {/* 확정안(12/4): 검색 칸과 서비스 여섯을 뺀다. 일자리 찾기는 아래 탭 · 오늘의 추천으로 들어간다 */}
      {!fin && (
        <>
          <form action={`/zz-home/${v}/jobs`} className="px-5 pt-2">
            {isNew && <input type="hidden" name="who" value="new" />}
            <input type="hidden" name="t" value="rec" />
            <label className="flex h-14 items-center gap-2 rounded-2xl bg-baro-field px-4">
              <Search className="size-6 shrink-0 text-slate-600" aria-hidden />
              <span className="sr-only">일자리 검색</span>
              <input name="q" placeholder="예: 요양보호사, 경비" className="h-full min-w-0 flex-1 bg-transparent text-body-1 font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none" />
            </label>
          </form>

          <ul className="grid grid-cols-3 gap-y-1 px-3 pt-4 pb-2">
            {SERVICES.map((s) => (
              <li key={s.id}>
                <Link href={s.href || zzUrl(v, isNew, {})} className="flex flex-col items-center gap-2 py-3">
                  <span className="flex size-15 items-center justify-center rounded-2xl bg-baro-field [&>svg]:size-10">
                    <ServiceIcon id={s.id} />
                  </span>
                  <span className="text-body-2 font-medium text-slate-800">{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {fin ? (
        // 확정안(12/4): B 처럼 연회색 바탕에 흰 카드 둘. 위는 B 오늘의 추천 카드 그대로, 아래는 같은 모양 카드에 다음 할 일 · 구직활동 · 출석
        <section className="space-y-4 px-5 pt-2 pb-4">
          {/* 로그인 전(12/7): 맨 위는 지원금 · 직업진단 안내, 가입 혜택 카드는 공고 아래로 */}
          {isNew ? <GuestStart /> : <TodayPick v={v} isNew={isNew} matched={matched} accent />}
          {!isNew && (
            <div className="rounded-card bg-white pt-5 pb-3">
              <NextStep isNew={isNew} fit />
              {activity}
            </div>
          )}
          {/* 12/8: 확정안에서 바로가기를 빼자 회원은 직업진단 · 자기소개서에 홈에서 들어갈 길이 없어져, 탭에 없는 세 곳(직업진단 · 자기소개서 · 상담) 바로가기를 다음 할 일 아래에 둔다 */}
          {!isNew && <ServiceGrid />}
          {!isNew && <AttendCard checked={checked} />}
        </section>
      ) : (
        // 다음 할 일 · 구직활동 · 포인트 · 출석을 굵은 띠 하나 아래 한 구역으로(12/2 간격 다듬기). 안에서는 선 · 바탕 없이 여백으로만 나눈다.
        // 출석은 구직활동 · 포인트 줄 오른쪽 끝 단추로(12/2 레이아웃 다듬기)
        <section className="border-t-8 border-slate-100 pt-6 pb-1">
          <NextStep isNew={isNew} />
          {activity}
        </section>
      )}

      <section className={cn(fin ? "mx-5 mb-4 rounded-card bg-white pt-5 pb-5" : "border-t-8 border-slate-100 pt-6 pb-6")}>
        <div className="flex items-center justify-between gap-3 pr-3 pl-5">
          <h2 className="min-w-0 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">
            {wish ? `${wish.d} ${wish.c === "all" ? "" : jobName(wish.c)} 공고` : isNew ? "수원시 일자리" : fin ? "조건별로 둘러보기" : "김영희님께 맞는 일자리"}
          </h2>
          {fin && isNew && (
            <Link href="/zz-home/final/onboarding?who=new" className="flex h-11 shrink-0 items-center px-2 text-body-2 font-medium text-slate-700">
              {wish ? "조건 바꾸기" : "내 조건 고르기"}
            </Link>
          )}
        </div>
        <div className="scrollbar-hidden mt-3 flex gap-1.5 overflow-x-auto px-5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === tab}
              onClick={() => setTab(t.id)}
              className={cn("h-11 shrink-0 rounded-full border bg-white px-3 text-body-2 whitespace-nowrap", t.id === tab ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-800")}
            >
              {t.label}
            </button>
          ))}
        </div>
        <ul key={tab} aria-live="polite" className="zz-swap mt-2 divide-y divide-border px-5">
          {shown.map((job) => (
            <JobItem key={job.id} job={job} v={v} brief />
          ))}
        </ul>
        <div className="px-5">
          <Link
            href={fin ? zzUrl(v, isNew, { ...(wish ? { d: wish.d, c: wish.c } : {}), ...FINAL_TAB[tab] }) : zzUrl("a", isNew, { t: tab })}
            className="mt-2 flex h-14 items-center justify-center gap-1 rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
          >
            {/* 보고 있는 탭에 맞춘 말(12/2). "같은 조건"은 무엇과 같다는 건지 모호했다 */}
            {tab === "rec" ? (isNew ? "추천 공고 더 보기" : "맞는 공고 더 보기") : tab === "public" ? "공공 일자리 더 보기" : `${tabs.find((t) => t.id === tab)?.label} 공고 더 보기`}
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        </div>
      </section>

      {fin && isNew && (
        <section className="px-5 pb-4">
          <JoinCard />
        </section>
      )}

      <section className={cn(fin ? "mx-5 mb-4 overflow-hidden rounded-card bg-white pt-4 pb-5" : "border-t-8 border-slate-100 pt-7 pb-6")}>
        <div className="flex items-center justify-between px-5">
          <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">신청할 수 있는 지원금</h2>
          <Link href="/support" className="flex h-11 items-center gap-0.5 text-body-2 font-medium text-slate-700">
            더 보기
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        {fin ? (
          <SupportCards />
        ) : (
        <ul className="scrollbar-hidden mt-2 flex gap-3 overflow-x-auto px-5">
          {SUPPORT_HIGHLIGHTS.slice(0, 4).map((s) => (
            <li key={s.id} className="w-60 shrink-0">
              <Link href="/support" className="flex h-full flex-col rounded-card border border-border p-5">
                <span className="text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{s.title}</span>
                <span className="mt-auto pt-3 text-title-3 font-semibold text-slate-900">{s.amount}</span>
              </Link>
            </li>
          ))}
        </ul>
        )}
      </section>

      <section className={cn(fin ? "mx-5 mb-4 rounded-card bg-white p-5" : "border-t-8 border-slate-100 px-5 pt-7 pb-6")}>
        <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">가진 자격증으로 찾기</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {LICENSES.map((l) => (
            <li key={l}>
              <Link href={fin ? zzUrl(v, isNew, { q: l }) : zzUrl("a", isNew, { t: "rec", q: l })} className="flex h-11 items-center rounded-full border border-slate-300 px-4 text-body-2 font-medium text-slate-800">
                {l}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn("px-5 pb-8", !fin && "pt-2")}>
        <Link href="/consulting" className={cn("flex items-center gap-4 rounded-card p-5", fin ? "bg-white" : "bg-baro-field")}>
          {fin ? (
            <Art name="headset" className="size-12 shrink-0" />
          ) : (
            <span className="[&>svg]:size-11">
              <ServiceIcon id="consulting" />
            </span>
          )}
          {fin ? (
            // 고워크처럼 위 작은 파란 글씨에 무엇인지, 아래 굵은 글씨에 왜 하는지
            <span className="min-w-0 flex-1">
              <span className="block text-body-3 font-semibold text-baro-blue-600">무료 1:1 취업 상담</span>
              {/* 큰 글씨(12/8)에서 "혼자 찾기 / 어렵다면 상담사가"로 갈라지지 않게 앞 묶음은 한 줄로 */}
              <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">
                <span className="whitespace-nowrap">혼자 찾기 어렵다면</span> 상담사가 같이 찾아 드려요
              </span>
            </span>
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">혼자 찾기 어렵다면 상담사가 같이 찾아 드려요</span>
              <span className="mt-1 block text-body-2 text-slate-700">1:1 취업 상담 신청</span>
            </span>
          )}
          <ChevronRight className="size-5 shrink-0 text-slate-600" aria-hidden />
        </Link>
      </section>
      <TabBar v={v} isNew={isNew} />
      {useSheet && <UseSheet points={points} final onClose={() => setUseSheet(false)} />}
    </div>
  );
}

/**
 * 확정안 로그인 전 가입 혜택 카드(12/7): 회원의 다음 할 일 카드와 같은 흰 카드 · 하늘색 칸 · 오리(알) 모양으로,
 * 가입하면 무엇이 생기는지 세 줄과 가입 단추. 파랑은 쓰지 않는다(위 오늘의 추천 단추가 이 화면의 파랑).
 * 가입 · 로그인 링크는 outside.tsx 가 받아 로그인 시트(guest.tsx)를 띄운다.
 */
const JOIN_BENEFITS = [
  { icon: Briefcase, title: "맞춤 공고", why: "희망 지역 · 직종에 맞는 공고를 골라 드려요" },
  { icon: GraduationCap, title: "교육포인트", why: "모은 포인트로 자격증 발급비 · 학점은행제 수강료를 내요" },
  { icon: MessageCircle, title: "카카오톡 알림", why: "내 조건에 맞는 새 공고를 카톡으로 알려 드려요" },
];

/**
 * 확정안 로그인 전 맨 위 카드(12/7 사용자 요청): 일자리 추천 대신 지원금 찾기 · 직업진단으로 이끈다.
 * 로그인 없이 바로 해 볼 수 있고 결과가 궁금해지는 두 가지라, 가입 전 첫 경험으로 둔다. 큰 단추는 지원금 하나(5060 에 단추가 둘이면 망설인다),
 * 직업진단은 아래 한 줄. 희망 지역 · 직종 고르기(첫 설정)는 아래 일자리 구역 제목 옆으로 옮겼다. 문구는 웹사이트 마이 · 지원금 소개와 같은 말
 */
function GuestStart() {
  return (
    <section className="rounded-card bg-white p-5">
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
        <Art name="pouch" priority className="size-18 shrink-0" />
      </div>
      <Link href="/zz-home/final/support?who=new" className="mt-4 flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
        지원금 찾기
        <ArrowRight className="size-5" aria-hidden />
      </Link>
      <Link href="/assessment" className="mt-4 flex items-center gap-3 border-t border-border pt-4">
        <Art name="assess" className="size-11 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">나에게 맞는 일이 궁금하다면</span>
          <span className="block text-body-2 text-slate-600">직업진단 받기 · 약 3~5분</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
      </Link>
    </section>
  );
}

/**
 * 확정안 회원 바로가기(12/8): 하단 탭(일자리 · 지원금 · 이력서)에 없는 셋만 한 줄로. 6칸은 탭과 겹치고 위 오리 카드와 그림이 몰려 과했다.
 * 다음 할 일 카드 아래. 흰 카드 · 3D 그림
 */
const SHORTCUTS: { label: string; art: ArtName; href: string }[] = [
  { label: "직업진단", art: "assess", href: "/assessment" },
  { label: "자기소개서", art: "send", href: "/zz-home/final/cover-letter" },
  { label: "취업 상담", art: "headset", href: "/consulting" },
];
function ServiceGrid() {
  return (
    <ul className="grid grid-cols-3 rounded-card bg-white px-2 py-3">
      {SHORTCUTS.map((s) => (
        <li key={s.label}>
          <Link href={s.href} className="flex flex-col items-center gap-1.5 py-2">
            <Art name={s.art} className="size-12" />
            <span className="text-body-2 font-medium break-keep text-slate-800">{s.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}


/**
 * 확정안 출석 카드(12/7 고워크 참고): 다음 할 일 카드 아래 따로 한 장. 그림 칸 + 위 작은 파란 글씨(받는 것) + 아래 굵은 글씨(할 일).
 * 출석 전에는 누르면 바로 출석(홈에서 한 번에), 하고 나면 출석 체크 화면(달력 · 오리)으로 간다. 마이의 출석 줄과 같은 모양
 */
function AttendCard({ checked }: { checked: boolean }) {
  const inner = (
    <>
      <Art name="calendar" className="size-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-baro-blue-600">{checked ? `${STREAK + 1}일째 출석 중` : `오늘 출석하면 ${CHECK_IN}P`}</span>
        <span className="block text-body-1 font-semibold text-slate-900">{checked ? "오늘 출석 완료" : "오늘 출석하기"}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-card bg-white px-5 py-4 text-left";
  return checked ? (
    <Link href="/zz-home/final/attendance" className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={checkIn} className={cls}>
      {inner}
    </button>
  );
}

function JoinCard() {
  return (
    <div className="rounded-card bg-white p-5">
      <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">가입하면 이렇게 도와 드려요</h2>
      <div className="relative mt-3 flex min-h-32 items-start overflow-hidden rounded-card bg-[#EEF3FC] p-5 pr-28">
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold break-keep text-slate-900">출석하면 알이 깨어나요</span>
          <span className="mt-1 block text-body-2 text-balance break-keep text-slate-700">출석할 때마다 교육포인트 {CHECK_IN}P가 쌓여요</span>
        </span>
        <CardDuck stage={0} />
      </div>
      <ul className="mt-5 space-y-4">
        {JOIN_BENEFITS.map(({ icon: Icon, title, why }) => (
          <li key={title} className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
              <span className="block text-body-2 break-keep text-slate-700">{why}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link href="/signup" className="mt-6 flex h-13 w-full items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
        회원가입하고 시작하기
      </Link>
      <p className="mt-3 text-center text-body-2 text-slate-600">
        이미 회원이세요?{" "}
        <Link href="/login" className="font-semibold text-slate-900 underline underline-offset-4">
          로그인
        </Link>
      </p>
    </div>
  );
}

/**
 * 확정안 오리 크기(12/7): 그림(384px)은 다섯 단계가 같은 비율이라 알이 하늘색 칸에 비해 작았다.
 * 단계마다 보이는 키를 80 · 86 · 92 · 98 · 104px 로 정해(자라는 티는 남기고) 칸 높이에 맞춘다.
 * 값 = 그 키 ÷ 그림 속 오리 키 비율(위 끝 192 · 178 · 151 · 90 · 37 → 발 379, 384 기준). 발은 칸 바닥에서 8px, 가운데는 오른쪽에서 60px.
 * 0일(12/7): 발 달린 알이 징그럽다는 의견에 둥지 속 알로 바꿨다(다 자란 오리 키의 54%, 둥지만큼 조금 키움)
 * 다 자란 오리(12/7): 모자 끝이 칸 위에서 7px, 가방이 오른쪽 끝에 붙어 답답해 110 으로 줄였다(위 여백 13px 남짓, 3단계와 비슷)
 */
const FIT_DUCK = [164, 164, 155, 130, 110];

/**
 * 하늘색 칸 오른쪽의 확정안 오리(12/7 "배치 다듬기"): 칸 바닥에 붙이지 않고 바닥에서 18px 위를 땅으로 두어 옅은 그림자 위에 세운다
 * (출석 체크 화면과 같은 방식). 칸은 그만큼 조금 높였다(min-h-32). 그림 바닥(384 중 376)을 땅에 맞추고, 가운데는 오른쪽에서 60px
 */
const CARD_GROUND = 18;
/** 그림 속 머리(알) 위 끝(384 기준). 말풍선 꼬리를 여기에 댄다 */
const HEAD_TOP = [194, 181, 153, 93, 39];
/**
 * grow = 할 일을 막 마쳤을 때(누른 뒤에만): 작게 시작해 통 튀며 커진다. 화면을 열 때는 swap(살짝 떠오름)만.
 * say = 머리 위 말풍선(12/7 "자랐어요 말풍선"). 칸 위로 조금 나가지만 진행 막대에는 닿지 않는다. 1.8초 뒤 사라진다
 */
function CardDuck({ stage, swap = false, grow = false, say }: { stage: number; swap?: boolean; grow?: boolean; say?: string }) {
  const size = FIT_DUCK[stage];
  return (
    <>
      {say && (
        <span
          aria-hidden
          className="zz-bubble absolute z-10 origin-bottom translate-x-1/2 rounded-full bg-white px-3 py-0.5 text-body-3 leading-5 font-bold whitespace-nowrap text-slate-900 shadow-md"
          style={{ right: 60, bottom: CARD_GROUND + (size * (376 - HEAD_TOP[stage])) / 384 }}
        >
          {say}
          <span className="absolute top-full left-1/2 -mt-[3px] size-1.5 -translate-x-1/2 rotate-45 bg-white" />
        </span>
      )}
      <span aria-hidden className="absolute right-[34px] h-2.5 w-[52px] rounded-[50%] bg-[#1B2B4B]/10 blur-[2px]" style={{ bottom: CARD_GROUND - 5 }} />
      <FinalDuck stage={stage} className={cn("absolute", grow ? "zz-grow origin-bottom" : swap && "zz-swap")} style={{ width: size, height: size, right: 60 - size / 2, bottom: CARD_GROUND - (size * 8) / 384 }} />
    </>
  );
}

function StepText({ label, why }: { label: string; why: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-body-1 font-semibold break-keep text-slate-900">{label}</span>
      <span className="mt-1 block text-body-2 text-balance break-keep text-slate-700">{why}</span>
    </span>
  );
}

/** 확정안에서 다섯 단계를 다 마쳤을 때 카드: 다 자란 오리(가방)와 함께 공고 보러 보낸다 */
const ALL_DONE = { label: "취업 준비를 모두 마쳤어요", why: "오리가 다 자랐어요. 이제 맞는 공고에 지원해 보세요", href: "/zz-home/final/jobs" };

/** 다음 할 일: 다섯 단계 중 아직 안 한 첫 단계 하나만 크게. 처음 온 사람은 첫 단계부터. fit = 확정안(오리를 칸에 맞춰 키운다). */
function NextStep({ isNew, fit = false }: { isNew: boolean; fit?: boolean }) {
  const stepsDone = useStepsDone();
  const [tapped, setTapped] = useState(false);
  const [cheer, setCheer] = useState<{ text: string; n: number } | null>(null); // n: 빨리 이어 눌러도 1.8초를 새로 센다
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 1800);
    return () => clearTimeout(t);
  }, [cheer]);
  // 확정안 회원: 누르면 한 단계씩 마친다(toast.tsx completeStep)
  const steps = isNew ? STEPS.map((s) => ({ ...s, done: false })) : fit ? STEPS.map((s, k) => ({ ...s, done: k < stepsDone })) : STEPS;
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  const char = useCharStyle();
  // A: 오리는 B 새싹처럼 이번 주 출석한 날만큼 자란다(12/4): 알 0일 · 깨는 중 1~2 · 아기 3~4 · 어린 오리 5~6 · 다 자람 7일
  // 확정안(12/7): 출석 대신 다음 할 일을 마친 만큼 자란다(duck.tsx duckBySteps). 다 마치면 카드가 사라지지 않고 다 자란 오리로 축하한다
  const checked = useCheckedIn();
  const duck = fit ? duckBySteps(doneCount) : [0, 1, 1, 2, 2, 3, 3, 4][Math.min(STREAK + (checked ? 1 : 0), 7)];
  const card = next ?? (fit ? ALL_DONE : null);
  if (!card) return null;
  return (
    <div className="px-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">다음 할 일</h2>
        <p className="text-body-3 text-slate-600">
          {!next ? `${steps.length}단계 모두 했어요` : doneCount ? `${steps.length}단계 중 ${doneCount}단계 했어요` : `모두 ${steps.length}단계`}
        </p>
      </div>
      <ol aria-hidden className="mt-3 flex gap-1">
        {steps.map((s) => (
          <li key={s.label} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-500", s.done ? (fit ? "bg-baro-blue" : "bg-slate-800") : "bg-slate-200")} />
        ))}
      </ol>
      {/* 캐릭터 시안(12/3): 옅은 하늘색 카드 오른쪽 아래에(앱처럼 카드의 그림으로). 글은 왼쪽에 자리를 비워 둔다.
          3D = 바로취업 앱 새(파란 모자 · 가방) 그림체에 3D 오리의 손 흔드는 자세, 2D = 평면 오리(char-style.tsx 토글).
          두 벌 다섯 단계는 크기 · 바닥선을 같게 맞춰 두어 자리 값이 하나다.
          확정안 큰 글씨(12/8)는 글 칸이 좁아 "나에게 / 맞는 일을"처럼 쪼개져, 오리 쪽 여백을 조금 줄인다(오리와 겹치지 않는 만큼) */}
      {fit && next && !isNew ? (
        // 확정안 회원: 카드를 누르면 그 할 일을 마친 것으로 하고 오리가 그 자리에서 자란다. 같은 그림(3 → 4단계)이어도 한 번 튀어 오른다
        <button type="button" onClick={() => {
            setTapped(true);
            // 그림이 바뀌면 "자랐어요!", 같은 그림(3 → 4단계)이면 다 자라기까지 한 번 남았다고
            setCheer({ text: duckBySteps(doneCount + 1) > duck ? "자랐어요!" : "한 번만 더!", n: doneCount + 1 });
            completeStep(steps.length);
          }} className="relative mt-3 flex min-h-32 w-full items-start rounded-card bg-[#EEF3FC] p-5 pr-28 text-left [html[data-zz-big]_&]:pr-24">
          <StepText label={card.label} why={card.why} />
          <span className="sr-only"> (누르면 마친 것으로 표시돼요)</span>
          <CardDuck key={doneCount} stage={duck} swap grow={tapped} say={cheer?.text} />
        </button>
      ) : (
        <Link href={card.href} className={cn("relative mt-3 flex items-start rounded-card bg-[#EEF3FC] p-5 pr-28", fit ? "min-h-32 [html[data-zz-big]_&]:pr-24" : "min-h-29 overflow-hidden")}>
          <StepText label={card.label} why={card.why} />
          {fit ? (
            // 확정안: 3D 로 정했고 단계마다 움직인다(duck.tsx)
            <CardDuck key={duck} stage={duck} swap grow={tapped} say={cheer?.text} />
          ) : (
            <Image key={`${char}-${duck}`} src={`/zz-home/duck${char}-${duck}.png`} alt="" width={384} height={384} className="zz-swap pointer-events-none absolute right-0 -bottom-2 size-30" />
          )}
        </Link>
      )}
    </div>
  );
}

/**
 * 확정안 지원금 카드(12/4): 웹사이트 홈 지원금 구역(home-draft3/support-bento)을 옮겼다.
 * - 맨 앞 대표 카드(국민내일배움카드): 옅은 파랑 바탕에 배움카드 그림을 오른쪽 아래로 잘리게, 금액은 크게 파랑
 * - 나머지: 흰 카드에 기관 로고 · 제목 · 금액. 금액은 핵심(숫자 · 전액 · 무료)만 파랑, 꾸밈말(최대 · /년)은 검정
 */
const LEAD_SUPPORT = "support-002";

function SupportCards() {
  const lead = SUPPORT_HIGHLIGHTS.find((s) => s.id === LEAD_SUPPORT) ?? SUPPORT_HIGHLIGHTS[0];
  const rest = SUPPORT_HIGHLIGHTS.filter((s) => s.id !== lead.id).slice(0, 3);
  return (
    <ul className="scrollbar-hidden mt-2 flex gap-3 overflow-x-auto px-5">
      <li className="w-72 shrink-0">
        <Link href={`/support/${lead.id}`} className="relative flex h-full min-h-44 flex-col overflow-hidden rounded-card bg-baro-blue-50 p-5">
          <Art name="learncard" className="pointer-events-none absolute right-3 bottom-3 size-24" />
          <OrgMark org={lead.org} />
          <span className="relative mt-3 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{lead.title}</span>
          <span className="relative mt-auto pt-3 text-title-2 font-bold tracking-[-0.02em] text-atomic-blue-600">{lead.amount}</span>
        </Link>
      </li>
      {rest.map((s) => (
        <li key={s.id} className="w-60 shrink-0">
          <Link href={`/support/${s.id}`} className="flex h-full flex-col rounded-card border border-border p-5">
            <OrgMark org={s.org} />
            <span className="mt-3 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{s.title}</span>
            <span className="mt-auto pt-3 text-title-3 font-semibold text-slate-900">
              <AmountText amount={s.amount} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 기관 로고(중앙부처만 있다). 없으면 기관 이름 글자로. */
function OrgMark({ org }: { org: string }) {
  const logo = resolveOrganizationLogo(org);
  return logo ? (
    <Image src={logo} alt={org} width={96} height={24} className="relative h-6 w-auto self-start" />
  ) : (
    <span className="relative text-body-3 font-semibold text-slate-700">{org}</span>
  );
}

/* 금액 글에서 핵심만 파랗게(웹사이트 support-bento 와 같은 규칙): "최대 195만원" → 195만원, "교육비 전액" → 전액 */
const KEY_PART = /(\d[\d,]*만원|전액|무료)/;

function AmountText({ amount }: { amount: string }) {
  const [before, key, after] = amount.split(KEY_PART);
  if (key === undefined) return amount;
  return (
    <>
      {before}
      <span className="text-atomic-blue-600">{key}</span>
      {after}
    </>
  );
}
