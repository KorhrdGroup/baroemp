"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ALargeSmall, Bell, Check, ChevronRight, Coins, FileText, Headphones, Info, KeyRound, LocateFixed, LogOut, MapPin, Megaphone, Plus, Settings as Gear, ShieldCheck, Star, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPhone, phoneOk, useConsults } from "./consulting";
import { useWish, wishText } from "./onboarding";
import type { Row } from "./data";
import { BackButton } from "./detail";
import { Art, type ArtName } from "./duck";
import { Coin, RECORDS, POINTS, STEPS } from "./activity";
import { SheetFrame } from "./motion";
import { TabBar } from "./parts";
import { CHECK_IN, EARN_LOG, read, subscribe, toggleSave, useAppliedIds, useCheckedIn, useEarned, useSavedIds, useStepsDone, useViewedIds, write } from "./toast";
import { FINAL_EXTRA_POINTS } from "./variant-a";
import { PointsUse, RequestCard, usePointRequests, useSpent } from "./points-use";
import { BossBanner } from "./boss";

/*
  확정안 마이 탭(12/7). 웹사이트 마이페이지(/mypage)를 앱 모양으로 옮겼다. 회원만(로그인 전엔 탭이 로그인 시트).
  - 위: 인사 · 희망 조건, 교육포인트(쓰기 화면 points-use.tsx · 내역 · 출석 체크 attendance.tsx), 찜 · 지원 · 최근 본 공고 수
  - 상담 신청 내역: 상담 신청 화면에서 보낸 것(consulting.tsx) + 예시 하나
  - 나의 취업 준비: 홈 "다음 할 일"과 같은 다섯 단계(STEPS)
  - 화면: 글자 크기 보통 · 크게(TextScaleHost)
  - 알림: 웹사이트처럼 "알림 모두 받기"가 카카오톡 공고 알림 · 교육 과정 소식을 함께 켠다. 휴대폰 알림은 앱에만 있는 줄
  - 내 계정: 내 정보 · 고객센터 · 로그아웃(누르면 로그인 전 홈으로)
  찜 · 지원 · 본 공고는 시안의 sessionStorage 값을 그대로 센다(toast.tsx). 이름 · 연락처는 예시
*/
const n = (v: number) => v.toLocaleString("ko-KR");
const ids = (raw: string) => raw.split(",").filter(Boolean);

/** 교육포인트 잔액: 홈과 같은 값(예시 기록 + 지난달까지 + 이 시안에서 쌓은 것 - 사용 신청한 것). */
function usePoints() {
  return POINTS + FINAL_EXTRA_POINTS + useEarned() - useSpent();
}

/** 교육포인트 쓰기 화면(points-use.tsx)에 잔액을 넘긴다. */
export function PointsUseScreen({ start }: { start?: string }) {
  return <PointsUse points={usePoints()} start={start} />;
}

/* 내 정보(12/7): 이름 · 휴대전화. 내 정보 화면에서 고치면 마이 인사 · 설정이 같은 값을 쓴다. 처음 값은 예시 회원 */
const ACCOUNT_KEY = "zz-account";
type Account = { name: string; phone: string };
const ACCOUNT_DEFAULT: Account = { name: "김영희", phone: "010-0000-0000" };
const EMAIL = "younghee@example.com";
export function useAccount(): Account {
  const raw = useSyncExternalStore(subscribe, () => read(ACCOUNT_KEY), () => null);
  return useMemo(() => (raw ? JSON.parse(raw) : ACCOUNT_DEFAULT), [raw]);
}
const maskPhone = (p: string) => `${p.slice(0, 4)}****${p.slice(-5)}`;

/*
  색(12/7, 고워크 참고): 고워크는 주황 하나 + 노란 P 동전만 쓴다. 여기도 파랑 하나(작은 색 글씨 · 다음 할 일 · 접수 표시)와
  노란 동전만 두고, 나머지 아이콘 · 칩은 무채색.
*/

/* 알림 스위치 셋. 화면을 오가도 남게 sessionStorage 에 둔다. */
const ALERT_KEY = "zz-alerts";
type Alerts = { push: boolean; kakao: boolean; news: boolean };
const ALERT_DEFAULT: Alerts = { push: true, kakao: false, news: false };
function useAlerts() {
  const raw = useSyncExternalStore(subscribe, () => read(ALERT_KEY), () => null);
  const value: Alerts = raw ? JSON.parse(raw) : ALERT_DEFAULT;
  return [value, (next: Alerts) => write(ALERT_KEY, JSON.stringify(next))] as const;
}

/*
  글자 크기(12/7). 웹사이트 머리줄의 "가 가"(screen-scale-control)와 같은 방식: 화면 전체를 zoom 으로 키운다(글자 토큰이 px 라).
  단계도 웹사이트처럼 보통 · 크게(120%) 둘. 확정안 화면에서만 켜지고, 테스트 참가자마다 처음으로 돌아가게 sessionStorage 에 둔다.
  12/8 "글자만 120%"(여백 · 그림은 그대로)와 비교해 보고 지금 방식(전체 120%)으로 정했다.
*/
export const SCALE_KEY = "zz-text-scale";
const SCALES = [
  { value: "1", label: "보통" },
  { value: "1.2", label: "크게" },
];
export const useTextScale = () => useSyncExternalStore(subscribe, () => read(SCALE_KEY) ?? "1", () => "1");

/*
  큰 글씨 줄바꿈 묶음(12/8). 줄이 좁아지면 "고칠 / 수 있어요" · "약 / 3~5분" · "발급비 / · 학점은행제"처럼 뜻 묶음이 갈라져,
  큰 글씨일 때만 화면 글의 그 사이 띄어쓰기를 줄 안 바뀌는 띄어쓰기(U+00A0)로 바꾼다. 글이 바뀌면(React 가 다시 그리면) 다시 붙인다.
*/
const NBSP = "\u00a0";
const BINDS: [RegExp, string][] = [
  [/(\S) 수 (있|없)/g, `$1${NBSP}수${NBSP}$2`], // 고칠 수 있어요 · 알 수 없어요
  [/약 (\d)/g, `약${NBSP}$1`], // 약 3~5분 · 약 2km
  [/ · /g, `${NBSP}· `], // 가운뎃점은 앞 낱말에 붙여 줄 머리에 오지 않게
  [/([가-힣]) (때|것)(?=[\s.,?!]|$)/g, `$1${NBSP}$2`], // 쓸 때 · 할 것
  [/([가-힣]) (\d[\d,]*P)/g, `$1${NBSP}$2`], // 교육포인트 300P
  [/(공고만?) 보기/g, `$1${NBSP}보기`], // 요양보호사 / 공고만 보기
];
function bindPhrases(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const before = n.nodeValue ?? "";
    const after = BINDS.reduce((t, [re, to]) => t.replace(re, to), before);
    if (after !== before) n.nodeValue = after;
  }
}

/** layout 에 하나. 확정안 주소에서만 고른 크기를 화면 전체에 건다. */
export function TextScaleHost() {
  const scale = useTextScale();
  const pathname = usePathname();
  useEffect(() => {
    const on = pathname.startsWith("/zz-home/final") && scale !== "1";
    document.documentElement.style.zoom = on ? scale : "";
    // 큰 글씨일 때만 줄바꿈 규칙(layout.tsx: 제목 balance · 본문 pretty)을 켠다
    if (on) document.documentElement.dataset.zzBig = "1";
    else delete document.documentElement.dataset.zzBig;
    return () => {
      document.documentElement.style.zoom = "";
      delete document.documentElement.dataset.zzBig;
    };
  }, [scale, pathname]);
  useEffect(() => {
    if (!pathname.startsWith("/zz-home/final") || scale === "1") return;
    const root = document.querySelector(".zz-soft");
    if (!root) return;
    bindPhrases(root);
    // 바꾼 글은 다시 걸리지 않아(띄어쓰기가 없어짐) 되돌림 없이 멈춘다
    const watch = new MutationObserver((list) => list.forEach((m) => (m.type === "characterData" ? bindPhrases(m.target) : m.addedNodes.forEach(bindPhrases))));
    watch.observe(root, { subtree: true, childList: true, characterData: true });
    return () => watch.disconnect();
  }, [scale, pathname]);
  return null;
}

/** 글자 크기 한 줄(12/7 간결하게): 다른 줄처럼 아이콘 · 제목, 오른쪽에 보통 · 크게 고르는 작은 칸 */
export function TextScaleRow() {
  const scale = useTextScale();
  return (
    <div className="flex items-center gap-3 px-5 py-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
        <ALargeSmall className="size-5" aria-hidden />
      </span>
      <span className="flex-1 text-body-1 font-semibold whitespace-nowrap text-slate-900">글자 크기</span>
      <div role="radiogroup" aria-label="글자 크기" className="flex shrink-0 rounded-xl bg-baro-field p-1">
        {SCALES.map((x) => {
          const on = scale === x.value;
          return (
            <button key={x.value} type="button" role="radio" aria-checked={on} onClick={() => write(SCALE_KEY, x.value)} className={cn("h-10 rounded-lg px-3.5 text-body-2", on ? "bg-white font-semibold text-slate-900 shadow-sm" : "font-medium text-slate-600")}>
              {x.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-baro-blue" : "bg-slate-300")}>
      <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-5.5" : "translate-x-0.5")} />
    </span>
  );
}

function SwitchRow({ icon: Icon, title, desc, on, onChange }: { icon: typeof Bell; title: string; desc: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <li>
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="@container flex w-full items-center gap-4 px-5 py-4 text-left">
        {/* 큰 글씨(12/8)로 줄이 좁으면 그림을 빼 설명이 네 줄로 쪼개지지 않게 */}
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700 @max-[19em]:hidden">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
          <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{desc}</span>
        </span>
        <Switch on={on} />
      </button>
    </li>
  );
}

/** 제목 한 줄 + 스위치. note 는 제목 옆에 옅게 */
function MiniSwitchRow({ title, note, on, onChange }: { title: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <li>
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-13 w-full items-center gap-3 px-5 py-2 text-left">
        <span className="min-w-0 flex-1 truncate text-body-1 font-medium text-slate-900">
          {title}
          {note && <span className="ml-1.5 text-body-2 text-slate-500">{note}</span>}
        </span>
        <Switch on={on} />
      </button>
    </li>
  );
}

function LinkRow({ href, onClick, icon: Icon, title, value }: { href?: string; onClick?: () => void; icon: typeof Bell; title: string; value?: string }) {
  const inner = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
        <Icon className="size-5" aria-hidden />
      </span>
      {/* 큰 글자(12/8)에서 값이 "010-***…"처럼 잘리지 않게, 모자라면 값이 제목 아래로 내려간다 */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="text-body-1 font-semibold whitespace-nowrap text-slate-900">{title}</span>
        {value && <span className="text-body-2 whitespace-nowrap text-slate-600">{value}</span>}
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </>
  );
  const cls = "flex min-h-16 w-full items-center gap-4 px-5 py-3 text-left";
  return <li>{href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>}</li>;
}

export function MyHome() {
  const points = usePoints();
  const saved = ids(useSavedIds()).length;
  const applied = ids(useAppliedIds()).length;
  const viewed = ids(useViewedIds()).length;
  const [alerts, setAlerts] = useAlerts();
  const wish = useWish();
  const consults = useConsults();
  const checked = useCheckedIn();
  const account = useAccount();
  const [logout, setLogout] = useState(false);
  // 홈 다음 할 일과 같은 값(누르면 한 단계씩 마친다, toast.tsx useStepsDone)
  const doneCount = useStepsDone();
  const steps = STEPS.map((s, k) => ({ ...s, done: k < doneCount }));
  // 다음 할 일 다섯 단계를 확정안 화면으로
  const stepHref: Record<string, string> = { "희망 조건 적기": "/zz-home/final/onboarding?from=my", "직업진단 받기": "/zz-home/final/assessment", "지원금 찾기": "/zz-home/final/support", "이력서 쓰기": "/zz-home/final/resume", "이력서 첨삭 받기": "/zz-home/final/resume" };
  const allOn = alerts.kakao && alerts.news;

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between pr-2 pl-5">
          <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">마이</h1>
          <Link href="/zz-home/final/my/settings" aria-label="설정" className="flex size-12 items-center justify-center text-slate-800">
            <Gear className="size-6" aria-hidden />
          </Link>
        </div>
      </header>

      <div className="space-y-4 px-5 pb-6">
        {/* 인사 · 희망 조건 */}
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
              <UserRound className="size-7" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold text-slate-900">{account.name}님</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">카카오로 로그인했어요</span>
            </span>
          </div>
          <Link href="/zz-home/final/onboarding?from=my" className="mt-4 flex items-center gap-3 rounded-xl bg-baro-field px-4 py-3.5">
            <MapPin className="size-5 shrink-0 text-slate-600" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-body-3 text-slate-600">희망 조건</span>
              {/* 큰 글씨(12/8): "수원시 영통구 · / 요양보호사"처럼 줄 끝에 "·"가 매달려, 조건마다 한 줄씩 두고 "·"는 뺀다 */}
              <span className="block text-body-2 font-semibold break-keep text-slate-900">
                {wishText(wish).split(" · ").map((part, i) => (
                  <span key={part} className="[html[data-zz-big]_&]:block">
                    {i > 0 && <span className="[html[data-zz-big]_&]:hidden"> · </span>}
                    {part}
                  </span>
                ))}
              </span>
            </span>
            <span className="shrink-0 text-body-2 font-medium text-slate-700">바꾸기</span>
          </Link>
        </section>

        {/* 교육포인트 */}
        <section className="rounded-card bg-white p-5">
          <Link href="/zz-home/final/my/points" className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-body-2 text-slate-700">내 교육포인트</span>
              <span className="mt-1 flex items-center gap-2 text-title-2 font-bold text-slate-900">
                <Coin />
                {n(points)}P
              </span>
            </span>
            <span className="flex items-center text-body-2 font-medium text-slate-700">
              내역
              <ChevronRight className="size-5 text-slate-400" aria-hidden />
            </span>
          </Link>
          <Link href="/zz-home/final/my/points/use" className="mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
            <Coins className="size-5" aria-hidden />
            교육포인트 쓰기
          </Link>
          {/* 출석(고워크처럼 위 작은 색 글씨에 받는 것, 아래 큰 글씨에 할 일) */}
          {/* 큰 글씨(12/8): "오늘 / 출석하면 300P"로 갈라져, 그림을 조금 줄여 한 줄에 넣는다. 더 좁으면 "오늘 출석하면 / 300P" */}
          <Link href="/zz-home/final/attendance" className="mt-2 flex items-center gap-3 rounded-xl bg-baro-field px-4 py-3">
            <Art name="calendar" className="size-10 shrink-0 [html[data-zz-big]_&]:size-8" />
            <span className="min-w-0 flex-1">
              <span className="block text-body-3 font-semibold text-baro-blue-600">{checked ? "내일 또 만나요" : `오늘\u00a0출석하면 ${CHECK_IN}P`}</span>
              <span className="block text-body-1 font-semibold text-slate-900">{checked ? "오늘 출석 완료" : "출석 체크하기"}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
          </Link>
        </section>

        {/* 찜 · 지원 · 최근 본 */}
        <section className="rounded-card bg-white">
          <ul className="grid grid-cols-3">
            {[
              { tab: "saved", label: "찜한 공고", count: saved, art: "star" as ArtName },
              { tab: "applied", label: "지원한 공고", count: applied, art: "send" as ArtName },
              { tab: "viewed", label: "최근 본 공고", count: viewed, art: "clock" as ArtName },
            ].map((x, k) => (
              <li key={x.tab} className={cn("relative", k > 0 && "before:absolute before:inset-y-5 before:left-0 before:w-px before:bg-slate-200")}>
                {/* 3D 그림(12/7, 고워크 바로가기처럼) 위에 수 · 이름 */}
                <Link href={`/zz-home/final/my/jobs?tab=${x.tab}`} className="flex min-h-22 flex-col items-center justify-center gap-0.5 py-4">
                  <Art name={x.art} className="mb-1 size-10" />
                  <span className="text-title-2 font-bold text-slate-900">{x.count}</span>
                  <span className="text-body-2 text-slate-700">{x.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 나의 취업 준비 */}
        <section className="rounded-card bg-white pt-5 pb-2">
          <div className="flex items-baseline justify-between px-5">
            <h2 className="text-title-3 font-semibold whitespace-nowrap text-slate-900">나의 취업 준비</h2>
            <p className="text-body-3 whitespace-nowrap text-slate-600">
              {steps.length}단계 중 {doneCount}단계 완료
            </p>
          </div>
          <ol className="mt-2">
            {steps.map((s, k) => {
              const next = !s.done && steps.findIndex((x) => !x.done) === k;
              return (
                <li key={s.label}>
                  <Link href={stepHref[s.label] ?? s.href} className={cn("mx-2 flex items-center gap-4 rounded-xl px-3 py-3.5", next && "bg-[#EEF3FC]")}>
                    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-body-2 font-semibold", s.done ? "bg-baro-blue-50 text-baro-blue-600" : next ? "bg-baro-blue text-white" : "bg-white text-slate-700 ring-1 ring-slate-300")}>
                      {s.done ? <Check className="size-4.5" strokeWidth={2.6} aria-hidden /> : k + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-body-1", s.done ? "font-medium text-slate-700" : "font-semibold text-slate-900")}>
                        {s.label}
                        <span className="sr-only">{s.done ? " (완료)" : next ? " (다음에 할 일)" : ""}</span>
                      </span>
                      {next && <span className="mt-0.5 block text-body-2 break-keep text-slate-700">{s.why}</span>}
                    </span>
                    {s.done ? (
                      <span className="shrink-0 rounded-md bg-baro-field px-2 py-0.5 text-body-3 font-semibold text-slate-600">완료</span>
                    ) : (
                      <span className={cn("shrink-0 text-body-2", next ? "font-semibold text-baro-blue-600" : "text-slate-500")}>{next ? "지금 하기" : ""}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>

        {/* 상담 신청 내역(12/7): 상담 신청 화면(consulting.tsx)에서 보낸 것 + 예시 하나. 새것이 위 */}
        <section className="rounded-card bg-white pt-5 pb-2">
          {/* 큰 글자(12/8)에서 제목 · 오른쪽 글이 서로 눌려 두 줄로 쪼개지지 않게, 모자라면 오른쪽 글이 아래로 */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5">
            <h2 className="flex items-center gap-2 text-title-3 font-semibold whitespace-nowrap text-slate-900">
              <Art name="headset" className="size-8 shrink-0" />
              상담 신청 내역
            </h2>
            <p className="text-body-3 whitespace-nowrap text-slate-600">무료 1:1 취업 상담</p>
          </div>
          <ul className="mt-2 divide-y divide-slate-100 px-5">
            {consults.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-4">
                <span className="min-w-0 flex-1">
                  <span className="block text-body-1 font-semibold break-keep text-slate-900">{c.topics.length ? c.topics.join(", ") : "취업 상담"}</span>
                  <span className="mt-0.5 block text-body-2 text-slate-600">
                    {c.date} 신청 · {c.channel}
                  </span>
                </span>
                <span className={cn("shrink-0 rounded-md px-2 py-1 text-body-3 font-semibold", c.status === "접수" ? "bg-baro-blue-50 text-baro-blue-600" : "bg-baro-field text-slate-700")}>
                  {c.status === "접수" ? "연락 기다리는 중" : "상담 완료"}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/zz-home/final/consulting" className="mx-2 mb-1 flex h-13 items-center justify-center gap-1.5 rounded-xl text-body-1 font-semibold text-slate-900">
            <Plus className="size-5" aria-hidden />
            새 상담 신청하기
          </Link>
        </section>

        {/* 사장님 모드 배너(12/8): 구직 내용 아래, 설정 묶음 위에. 누르면 사장님 화면으로 */}
        <BossBanner />

        {/* 알림: 알림함 "받을 알림 고르기"가 #alerts 로 온다 */}
        <section id="alerts" className="scroll-mt-20 rounded-card bg-white">
          <div className="flex items-center justify-between pt-3 pr-2 pl-5">
            <h2 className="text-title-3 font-semibold text-slate-900">알림</h2>
            <Link href="/zz-home/final/notifications" className="flex h-11 items-center px-2 text-body-2 font-medium text-slate-700">
              받은 알림
              <ChevronRight className="size-5 text-slate-400" aria-hidden />
            </Link>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allOn}
            onClick={() => setAlerts({ ...alerts, kakao: !allOn, news: !allOn })}
            className={cn("mx-2 mt-1 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-3 text-left", !allOn && "bg-[#EEF3FC]")}
          >
            <Art name="bell" className="size-11 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold text-slate-900">알림 모두 받기</span>
              <span className="block text-body-2 break-keep text-slate-700">{allOn ? "모두 받고 있어요" : "내 조건 새 공고 일주일에 12건"}</span>
            </span>
            <Switch on={allOn} />
          </button>
          {/* 간결하게(12/7): 아이콘 · 설명 없이 제목과 스위치만. 광고성 정보는 "광고"를 옅게 붙인다 */}
          <ul className="pb-1">
            <MiniSwitchRow title="휴대폰 알림" on={alerts.push} onChange={(push) => setAlerts({ ...alerts, push })} />
            <MiniSwitchRow title="카카오톡 공고 알림" on={alerts.kakao} onChange={(kakao) => setAlerts({ ...alerts, kakao })} />
            <MiniSwitchRow title="교육 · 이벤트 소식" note="광고" on={alerts.news} onChange={(news) => setAlerts({ ...alerts, news })} />
          </ul>
        </section>

        {/* 화면: 글자 크기 한 줄 */}
        <section className="rounded-card bg-white">
          <TextScaleRow />
        </section>

        {/* 내 계정 */}
        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">내 계정</h2>
          <ul className="divide-y divide-slate-100 pb-1">
            <LinkRow href="/zz-home/final/my/account" icon={UserRound} title="내 정보" value={maskPhone(account.phone)} />
            <LinkRow href="/zz-home/final/my/help" icon={Headphones} title="고객센터" />
            <LinkRow onClick={() => setLogout(true)} icon={LogOut} title="로그아웃" />
          </ul>
        </section>
        <p className="px-1 text-body-3 text-slate-500">이용약관 · 개인정보처리방침 · 버전 1.0.0</p>
      </div>

      <TabBar v="final" isNew={false} current="마이" />
      {logout && <LogoutSheet onClose={() => setLogout(false)} />}
    </div>
  );
}

/** 로그아웃 확인 시트: 마이 · 설정이 함께 쓴다. 로그아웃하면 로그인 전 홈으로 */
export function LogoutSheet({ onClose, note = "찜한 공고와 교육포인트는 그대로 남아 있어요. 다시 로그인하면 이어서 볼 수 있어요." }: { onClose: () => void; note?: string }) {
  const router = useRouter();
  return (
    <SheetFrame label="로그아웃" onClose={onClose} className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">로그아웃할까요?</h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">{note}</p>
          <div className="mt-6 grid grid-cols-2 gap-2">
            <button type="button" onClick={close} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              취소
            </button>
            <button type="button" onClick={() => router.push("/zz-home/final?who=new")} className="h-14 rounded-xl bg-slate-800 text-body-1 font-semibold text-white">
              로그아웃
            </button>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/* ───────── 설정 ───────── */

/*
  확정안 설정(12/7). 마이 머리줄 톱니에서 온다. 마이에 없는 것만 둔다(12/7 사용자 결정 - 알림 스위치 · 글자 크기 · 내 정보 ·
  고객센터 · 로그아웃 · 마케팅 수신은 마이와 겹쳐 뺐다): 위치 정보 · 계정(로그인 방식 · 휴대폰 인증) · 약관 · 앱 버전 · 회원 탈퇴.
  휴대폰 인증 · 회원 탈퇴는 내 정보 화면으로. 아직 시안이 없는 화면(약관)은 웹사이트 주소로 두어 "준비 중" 알림이 뜬다(outside.tsx).
*/
const LOCATION_KEY = "zz-location";

function InfoRow({ icon: Icon, title, value }: { icon: typeof Bell; title: string; value: string }) {
  return (
    <li className="flex min-h-16 items-center gap-4 px-5 py-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="text-body-1 font-semibold whitespace-nowrap text-slate-900">{title}</span>
        <span className="text-body-2 whitespace-nowrap text-slate-600">{value}</span>
      </span>
    </li>
  );
}

export function Settings() {
  const location = useSyncExternalStore(subscribe, () => read(LOCATION_KEY) === "1", () => false);
  const head = "px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900";

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback="/zz-home/final/my" label="마이" />
        </div>
      </header>
      <div className="space-y-4 px-5 pb-10">
        <h1 className="px-1 text-title-1 font-bold tracking-[-0.02em] text-slate-900">설정</h1>

        <section className="rounded-card bg-white">
          <h2 className={head}>위치</h2>
          <ul className="pb-1">
            <SwitchRow icon={LocateFixed} title="위치 정보 사용" desc="지금 있는 곳에서 가까운 공고를 먼저 보여 줘요" on={location} onChange={(on) => write(LOCATION_KEY, on ? "1" : "0")} />
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className={head}>계정</h2>
          <ul className="divide-y divide-slate-100 pb-1">
            <InfoRow icon={KeyRound} title="로그인 방식" value="카카오" />
            <LinkRow href="/zz-home/final/my/account" icon={ShieldCheck} title="휴대폰 인증" value="인증 완료" />
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className={head}>약관 · 정보</h2>
          <ul className="divide-y divide-slate-100 pb-1">
            <LinkRow href="/terms" icon={FileText} title="이용약관" />
            <LinkRow href="/privacy" icon={ShieldCheck} title="개인정보처리방침" />
            <InfoRow icon={Info} title="앱 버전" value="1.0.0 · 최신 버전" />
          </ul>
        </section>

        <Link href="/zz-home/final/my/account?withdraw=1" className="mx-auto flex h-11 w-fit items-center px-3 text-body-2 font-medium text-slate-500 underline underline-offset-4">
          회원 탈퇴
        </Link>
      </div>
    </div>
  );
}

/* ───────── 내 정보 ───────── */

/*
  확정안 내 정보(12/7). 웹사이트 /mypage/account 를 앱 모양으로: 이름 · 휴대전화 · 이메일(못 바꿈), 마케팅 정보 · 알림톡 받기, 탈퇴하기.
  마이 내 계정 · 설정(내 정보 · 휴대폰 인증 · 회원 탈퇴)에서 온다. withdraw=1 이면 탈퇴 시트를 바로 연다.
  저장은 sessionStorage(zz-account). 탈퇴 시트의 말 · 이유는 웹사이트 그대로, 시안이라 탈퇴하면 로그인 전 홈으로만 간다.
*/
const REASONS = ["원하는 공고가 없어요", "알림이 너무 자주 와요", "쓰기가 어려워요", "개인정보가 걱정돼요", "취업에 성공했어요", "기타"];

export function AccountScreen({ withdraw = false }: { withdraw?: boolean }) {
  const account = useAccount();
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(withdraw);
  // 저장된 값이 바뀌면(처음 그릴 때 브라우저 값이 들어오는 것 포함) 칸을 그 값으로 다시 채운다
  return <AccountForm key={`${account.name}|${account.phone}`} account={account} saved={saved} onSaved={() => setSaved(true)} leaving={leaving} setLeaving={setLeaving} />;
}

function AccountForm({ account, saved, onSaved, leaving, setLeaving }: { account: Account; saved: boolean; onSaved: () => void; leaving: boolean; setLeaving: (on: boolean) => void }) {
  const [alerts, setAlerts] = useAlerts();
  const [name, setName] = useState(account.name);
  const [phone, setPhone] = useState(account.phone);
  const changed = name.trim() !== account.name || phone !== account.phone;
  const ok = name.trim() && phoneOk(phone);
  const field = "mt-2 h-14 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none disabled:bg-baro-field disabled:text-slate-500";
  const label = "block text-body-1 font-semibold text-slate-900";

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback="/zz-home/final/my" />
        </div>
      </header>
      <div className="flex-1 space-y-4 px-5 pb-6">
        <div className="px-1">
          <h1 className="text-title-1 font-bold tracking-[-0.02em] text-slate-900">내 정보</h1>
          <p className="mt-1 text-body-2 text-slate-600">연락받을 정보와 소식 받기를 고칠 수 있어요.</p>
        </div>

        <section className="space-y-6 rounded-card bg-white p-5">
          {saved && !changed && (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold text-slate-800">
              <Check className="size-5" aria-hidden />
              바꾼 내용을 저장했어요.
            </p>
          )}
          <label className="block">
            <span className={label}>이름</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
            {!name.trim() && <span className="mt-1.5 block text-body-2 text-baro-danger">이름을 적어 주세요.</span>}
          </label>
          <label className="block">
            <span className="flex items-center justify-between gap-2">
              <span className={label}>휴대전화번호</span>
              {phone === account.phone && (
                <span className="inline-flex items-center gap-1 text-body-3 font-semibold text-slate-700">
                  <ShieldCheck className="size-4" aria-hidden />
                  인증 완료
                </span>
              )}
            </span>
            <input value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" className={field} />
            {phone && !phoneOk(phone) ? (
              <span className="mt-1.5 block text-body-2 text-baro-danger">휴대폰 번호를 끝까지 적어 주세요.</span>
            ) : (
              <span className="mt-1.5 block text-body-2 text-slate-600">공고 알림도 이 번호로 보내드려요.</span>
            )}
          </label>
          <label className="block">
            <span className={label}>이메일</span>
            <input value={EMAIL} disabled className={field} />
            <span className="mt-1.5 block text-body-2 text-slate-600">이메일은 바꿀 수 없어요.</span>
          </label>
          <p className="flex items-center gap-2 text-body-2 text-slate-600">
            <KeyRound className="size-4" aria-hidden />
            카카오로 로그인했어요
          </p>
        </section>

        <section className="rounded-card bg-white">
          <ul>
            <SwitchRow icon={Megaphone} title="마케팅 정보 · 알림톡 받기" desc="지원금 · 교육 · 서비스 소식을 카카오톡으로 받아요." on={alerts.news} onChange={(news) => setAlerts({ ...alerts, news })} />
          </ul>
        </section>

        {/* 되돌릴 수 없는 일이라 카드 밖 오른쪽 아래에 작게(웹사이트와 같게) */}
        <div className="flex justify-end">
          <button type="button" onClick={() => setLeaving(true)} className="h-11 px-2 text-body-2 font-medium text-slate-500 underline underline-offset-4">
            탈퇴하기
          </button>
        </div>
      </div>

      <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={!changed || !ok}
          onClick={() => {
            onSaved();
            write(ACCOUNT_KEY, JSON.stringify({ name: name.trim(), phone }));
          }}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          저장하기
        </button>
      </div>
      {leaving && <WithdrawSheet onClose={() => setLeaving(false)} />}
    </div>
  );
}

function WithdrawSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  return (
    <SheetFrame label="탈퇴하기" onClose={onClose} className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">정말 탈퇴하시겠어요?</h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">계정과 함께 이력서·자기소개서, 찜한 일자리·지원제도, 직업진단·지원금 진단 결과가 모두 삭제돼요. 삭제한 정보는 되돌릴 수 없어요.</p>
          <p className="mt-5 text-body-1 font-semibold text-slate-900">
            떠나시는 이유를 알려주시겠어요? <span className="font-medium text-slate-500">(선택)</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reason === r}
                onClick={() => setReason(reason === r ? null : r)}
                className={cn("h-11 rounded-full border px-4 text-body-2", reason === r ? "border-slate-800 bg-slate-800 font-semibold text-white" : "border-slate-300 bg-white font-medium text-slate-800")}
              >
                {r}
              </button>
            ))}
          </div>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="더 하고 싶은 말씀이 있다면 적어주세요."
            className="mt-3 w-full resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-body-1 font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none"
          />
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={close} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              돌아가기
            </button>
            <button type="button" onClick={() => router.push("/zz-home/final?who=new")} className="h-14 rounded-xl bg-baro-danger text-body-1 font-semibold text-white">
              탈퇴하기
            </button>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/* ───────── 찜 · 지원 · 최근 본 공고 ───────── */

const TABS = [
  { id: "saved", label: "찜한 공고" },
  { id: "applied", label: "지원한 공고" },
  { id: "viewed", label: "최근 본 공고" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/* 지원 단계(웹사이트 job-application-status-control 의 세 칸). 회원이 직접 바꾼다. */
const STAGES = ["지원했어요", "면접 봤어요", "합격했어요"] as const;
const STAGE_KEY = "zz-applied-stage";
function useStages() {
  const raw = useSyncExternalStore(subscribe, () => read(STAGE_KEY), () => null);
  const value: Record<string, number> = raw ? JSON.parse(raw) : {};
  return [value, (id: string, k: number) => write(STAGE_KEY, JSON.stringify({ ...value, [id]: k }))] as const;
}

const EMPTY: Record<Tab, { title: string; body: string; art: ArtName }> = {
  saved: { art: "star", title: "아직 찜한 공고가 없어요", body: "마음에 드는 공고에서 별을 누르면 여기에 모여요." },
  applied: { art: "send", title: "아직 지원한 공고가 없어요", body: "공고 화면에서 지원하면 여기에서 면접 · 합격 소식까지 적어 둘 수 있어요." },
  viewed: { art: "clock", title: "아직 본 공고가 없어요", body: "공고를 열어 보면 최근 본 순서로 여기에 남아요." },
};

export function MyJobs({ jobs, tab: first }: { jobs: Row[]; tab: string }) {
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === first) ? (first as Tab) : "saved");
  const raw = { saved: useSavedIds(), applied: useAppliedIds(), viewed: useViewedIds() };
  const [stages, setStage] = useStages();
  const byId = new Map(jobs.map((j) => [j.id, j]));
  // 새로 담은 것이 위로
  const list = ids(raw[tab])
    .reverse()
    .map((id) => byId.get(id))
    .filter((j): j is Row => Boolean(j));

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback="/zz-home/final/my" label="마이" />
        </div>
        {/* 탭은 글자 너비만큼은 늘 차지하고(큰 글자에서 "최근 본 공고 1"이 두 줄로 깨지지 않게), 모자라면 옆으로 민다 */}
        <div role="tablist" className="scrollbar-hidden flex overflow-x-auto border-b border-border px-2">
          {TABS.map((t) => {
            const on = t.id === tab;
            const count = ids(raw[t.id]).length;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.id)}
                className={cn("relative h-13 flex-[1_0_auto] px-2 text-body-1 whitespace-nowrap", on ? "font-semibold text-slate-900" : "font-medium text-slate-600")}
              >
                {t.label} {count > 0 && <span className={on ? "text-slate-900" : "text-slate-500"}>{count}</span>}
                {on && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-slate-900" />}
              </button>
            );
          })}
        </div>
      </header>

      <div key={tab} className="zz-swap px-5 pt-4 pb-10">
        {list.length === 0 ? (
          <div className="mt-10 flex flex-col items-center text-center">
            {/* 3D 그림(12/7): 마이의 찜 · 지원 · 최근 본 그림과 같은 것 */}
            <Art name={EMPTY[tab].art} className="size-20" />
            <p className="mt-3 text-title-3 font-semibold text-slate-900">{EMPTY[tab].title}</p>
            <p className="mt-1.5 max-w-72 text-body-2 break-keep text-slate-700">{EMPTY[tab].body}</p>
            <Link href="/zz-home/final/jobs" className="mt-6 flex h-13 items-center rounded-xl bg-baro-blue px-6 text-body-1 font-semibold text-white">
              공고 둘러보기
            </Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {list.map((j) => (
              <li key={j.id} className="rounded-card bg-white p-5">
                <div className="flex items-start gap-2">
                  <Link href={`/zz-home/final/jobs/${j.id}`} className="min-w-0 flex-1">
                    <p className="truncate text-body-2 text-slate-600">
                      {j.company} · {j.district}
                    </p>
                    <p className="mt-1 line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{j.title}</p>
                    <p className="mt-2 text-body-2 text-slate-700">
                      {j.salaryType} <span className="font-semibold text-slate-900">{j.salary}</span> · <span className={cn(j.urgent && "font-semibold text-baro-danger")}>{j.deadline}</span>
                    </p>
                  </Link>
                  {tab === "saved" && (
                    <button type="button" onClick={() => toggleSave(j.id)} aria-label="찜 취소" className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center">
                      <Star className="size-6 fill-baro-blue text-baro-blue" aria-hidden />
                    </button>
                  )}
                </div>
                {tab === "applied" && (
                  <div role="radiogroup" aria-label="지원 단계" className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-baro-field p-1">
                    {STAGES.map((s, k) => {
                      const on = (stages[j.id] ?? 0) === k;
                      return (
                        <button key={s} type="button" role="radio" aria-checked={on} onClick={() => setStage(j.id, k)} className={cn("h-11 rounded-lg text-body-2", on ? "bg-white font-semibold text-slate-900 shadow-sm" : "font-medium text-slate-600")}>
                          {s}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ───────── 교육포인트 내역 ───────── */

type Log = { point: number; reason: string };
const EARN_EMPTY = "[]";

export function MyPoints() {
  const points = usePoints();
  const requests = usePointRequests();
  const logRaw = useSyncExternalStore(subscribe, () => read(EARN_LOG) ?? EARN_EMPTY, () => EARN_EMPTY);
  const fresh: Log[] = JSON.parse(logRaw);
  const today = new Date();
  const todayYmd = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, "0")}.${String(today.getDate()).padStart(2, "0")}`;
  const rows = [
    ...requests.map((c) => ({ when: c.date === todayYmd ? "오늘" : c.date.slice(5), title: "사용 신청(상담 후 차감)", point: -c.amount })),
    ...fresh.map((l) => ({ when: "방금", title: l.reason, point: l.point })),
    ...RECORDS.filter((r) => r.point > 0).map((r) => ({ when: r.when, title: r.title, point: r.point })),
    { when: "11월까지", title: "지난달까지 모은 교육포인트", point: FINAL_EXTRA_POINTS },
  ];

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback="/zz-home/final/my" label="마이" />
        </div>
      </header>
      <div className="space-y-4 px-5 pb-10">
        <section className="rounded-card bg-white p-5">
          <p className="text-body-2 text-slate-700">내 교육포인트</p>
          <p className="mt-1 flex items-center gap-2 text-title-1 font-bold text-slate-900">
            <Coin className="size-8" />
            {n(points)}P
          </p>
          <p className="mt-2 text-body-2 break-keep text-slate-600">자격증 발급비 · 학점은행제 수강료를 1만P부터 낼 수 있어요. 1P는 1원이에요.</p>
          <Link href="/zz-home/final/my/points/use" className="mt-4 flex h-13 w-full items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            교육포인트 쓰기
          </Link>
        </section>

        {requests.length > 0 && (
          <section className="rounded-card bg-white p-5">
            <h2 className="text-title-3 font-semibold text-slate-900">사용 신청</h2>
            <div className="mt-1 divide-y divide-slate-100">
              {requests.map((c) => (
                <RequestCard key={c.id} request={c} className="rounded-none border-0 px-0 py-4" />
              ))}
            </div>
          </section>
        )}

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 text-title-3 font-semibold text-slate-900">{requests.length ? "쌓고 쓴 내역" : "쌓인 내역"}</h2>
          <ul className="divide-y divide-slate-100 px-5 pb-2">
            {rows.map((r, k) => (
              <li key={k} className="flex items-center justify-between gap-3 py-4">
                <span className="min-w-0">
                  <span className="block text-body-1 font-medium text-slate-900">{r.title}</span>
                  <span className="mt-0.5 block text-body-3 text-slate-600">{r.when}</span>
                </span>
                <span className={cn("shrink-0 text-body-1 font-semibold", r.point < 0 ? "text-slate-500" : "text-slate-900")}>{r.point < 0 ? `-${n(-r.point)}` : `+${n(r.point)}`}P</span>
              </li>
            ))}
          </ul>
        </section>
        <p className="px-1 text-body-3 break-keep text-slate-500">교육포인트는 출석 · 공고 찜 · 지원 · 취업 준비 단계를 마칠 때 쌓여요. 내역은 예시예요.</p>
      </div>
    </div>
  );
}
