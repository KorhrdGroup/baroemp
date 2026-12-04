"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Award, Bell, Check, ChevronRight, GraduationCap, MapPin, Minus, Plus, X } from "lucide-react";
import { ServiceIcon } from "@/features/home-draft/service-icons";
import { cn } from "@/lib/utils";
import { COUPON, MISSIONS, POINTS, STREAK } from "./activity";
import { useCharStyle } from "./char-style";
import { zzUrl } from "./categories";
import type { Row } from "./data";
import { SheetFrame } from "./motion";
import { JobCard, TabBar } from "./parts";
import { CHECK_IN, MISSION, checkIn, completeWeek, read, subscribe, useCheckedIn, useEarned, useWeekCounts, write } from "./toast";

const n = (v: number) => v.toLocaleString("ko-KR");
const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

/**
 * B. 고워크 형식: 카드를 위에서 아래로 쌓는 홈.
 * 맨 위에 내 포인트, 그 아래 오늘의 추천 · 이번 주 출석 · 미션(한 카드), 그다음 집 근처 공고 카드.
 * 미션은 누르면 그 일을 하러 가고, 시안에서 본 · 찜한 · 지원한 만큼 숫자가 오른다(12/2).
 * 포인트는 홈에서 보이는 만큼만: 잔액, 출석, 이번 주 미션. 적립 금액 · 자격증 같은 자세한 내용은 뺐다.
 * 파랑은 "추천 공고 모두 보기" 단추 하나에만(12/2). 출석 점 · 미션 체크 · 카드 단추는 짙은 회색.
 * 카드 글은 고워크처럼 두 줄(12/2): 위 작은 글씨에 받는 것(포인트), 아래 큰 글씨에 할 일.
 */
export function VariantB({ isNew, matched, near }: { isNew: boolean; matched: Row[]; near: Row[] }) {
  // 과제("집 근처 요양보호사 공고 찾아 지원")의 답이 첫 화면에 보이게, 추천 카드 안에 맞춤 공고 2건을 바로 둔다(12/2).
  const top = isNew ? [] : matched.slice(0, 2);
  const nearRest = near.filter((j) => !top.some((t) => t.id === j.id)).slice(0, 3);
  const checked = useCheckedIn();
  const earned = useEarned();
  const streak = STREAK + (checked ? 1 : 0);
  const sprout = [0, 1, 1, 2, 2, 3, 3, 4][Math.min(streak, 7)];
  const char = useCharStyle();
  const points = POINTS + earned;
  const [useSheet, setUseSheet] = useState(false);
  // 이번 주 미션: 예시 값에 이 시안에서 한 것을 더한다. 누르면 그 일을 하러 간다.
  const counts = useWeekCounts();
  const missions = MISSIONS.map((m) => {
    const count = Math.min(m.goal, m.base + counts[m.id]);
    const href = zzUrl("b", isNew, m.id === "saves" ? { s: "near" } : { c: "care_worker", s: "rec" });
    return { ...m, count, done: count >= m.goal, href };
  });
  const left = missions.filter((m) => !m.done).length;
  const allDone = left === 0;
  // 모두 채우면 한 번만 "이번 주 미션 달성" 포인트(알림이 뜬다)
  useEffect(() => {
    if (allDone && !isNew) completeWeek();
  }, [allDone, isNew]);

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field pt-[env(safe-area-inset-top)]">
      <header className="flex h-16 items-center justify-between pr-2 pl-5">
        {isNew ? (
          <Link href="/login" className="flex h-12 items-center text-body-1 font-semibold text-slate-900">
            로그인하고 시작하기
          </Link>
        ) : (
          <button type="button" onClick={() => setUseSheet(true)} className="flex h-12 items-center gap-1.5 text-title-3 font-semibold text-slate-900">
            <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-slate-800 text-body-3 font-semibold text-white">
              P
            </span>
            <span className="sr-only">내 교육포인트</span>
            {n(points)}
            <ChevronRight className="size-5 text-slate-500" aria-hidden />
          </button>
        )}
        <Link href="/mypage" aria-label="알림" className="flex size-12 items-center justify-center text-slate-800">
          <Bell className="size-6" aria-hidden />
        </Link>
      </header>

      <div className="space-y-4 px-5 pb-8">
        {/* 포인트 쓰는 곳까지 얼마나 남았는지(12/2). 누르면 쓰는 곳 판 */}
        {!isNew && <ResumeNudge />}
        <TodayPick v="b" isNew={isNew} matched={matched} />

        {isNew ? (
          <Link href="/signup" className="flex items-center gap-4 rounded-card bg-white p-5">
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">가입하면 출석 · 미션으로 교육포인트가 쌓여요</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
          </Link>
        ) : (
          <>
            {/* 쿠폰 막대는 추천 카드 아래, 출석 · 미션 위(12/2 레이아웃 다듬기): 포인트 이야기를 한데 모으고 추천 카드를 첫 화면 위로 */}
            <CouponStrip points={points} onOpen={() => setUseSheet(true)} />
            {/* 출석과 이번 주 미션을 한 카드로(12/2): 들르는 일(출석)과 구직 활동(미션)을 한 습관으로 묶는다 */}
            {/* 새싹 화분 캐릭터 시안(12/3): 윗부분 옅은 연두 띠의 바닥선에 화분을 올린다. 이번 주 출석한 날만큼 자란다
                (씨앗 0일 · 새싹 1~2 · 잎 둘 3~4 · 봉오리 5~6 · 꽃 7일). 자란 잎 · 꽃이 카드 위로 살짝 나오게 카드는 자르지 않는다.
                3D = 무광 2.5D 화분, 2D = 평면 화분(char-style.tsx 토글). 두 벌은 크기 · 바닥선을 같게 맞춰 두었다 */}
            <section className="relative rounded-card bg-white p-5">
              <span aria-hidden className="absolute inset-x-0 top-0 h-25 rounded-t-card bg-[#F0F6EA]" />
              <Image
                key={`${char}-${sprout}`}
                src={char === "3d" ? `/zz-home/sprout25d-${sprout}.png` : `/zz-home/sprout-${sprout}.png`}
                alt=""
                width={384}
                height={384}
                className="zz-swap pointer-events-none absolute -top-3 right-1.5 size-30"
              />
              <p className="relative text-body-2 font-medium text-slate-600">{allDone ? `미션 ${n(MISSION)}P 받았어요` : `미션 다 채우면 ${n(MISSION)}P`}</p>
              <h2 className="relative mt-1 text-title-3 font-semibold text-slate-900">이번 주 출석 · 미션</h2>
              <ol className="mt-9 grid grid-cols-7 gap-1 text-center">
                {DAYS.map((d, i) => {
                  const on = i < streak;
                  // 오늘 칸은 테두리 + "오늘"(C 출석 도장판과 같게, 12/3)
                  const today = i === STREAK;
                  return (
                    <li key={d} className="flex flex-col items-center gap-1">
                      <span className={cn("flex size-8 items-center justify-center rounded-full", on ? "bg-slate-800 text-white" : today ? "border-2 border-slate-800 text-slate-900" : "bg-slate-100 text-slate-400")}>
                        {on ? <Check className="size-4" strokeWidth={2.6} aria-hidden /> : <span className="text-body-3 font-medium">{i + 1}</span>}
                      </span>
                      <span className={cn("text-body-3", today ? "font-semibold text-slate-900" : "text-slate-600")}>{today ? "오늘" : d}</span>
                    </li>
                  );
                })}
              </ol>
              <button
                type="button"
                disabled={checked}
                onClick={checkIn}
                className="mt-3 h-12 w-full rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900 disabled:border-slate-300 disabled:font-medium disabled:text-slate-500"
              >
                {checked ? `오늘 출석 완료 · ${streak}일째` : `오늘 출석하고 ${n(CHECK_IN)}P 받기`}
              </button>
              <ul className="mt-4 divide-y divide-border border-t border-border">
                {missions.map((m) => (
                  <li key={m.id}>
                    <Link href={m.href} className="flex min-h-15 items-center gap-3 py-3">
                      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full transition-colors duration-300", m.done ? "bg-slate-800 text-white" : "border-2 border-slate-300")}>
                        {m.done && <Check className="size-4" strokeWidth={3} aria-hidden />}
                      </span>
                      <span className={cn("flex-1 text-body-1 break-keep", m.done ? "text-slate-500 line-through" : "font-semibold text-slate-900")}>{m.label}</span>
                      <span className="text-body-1 font-medium text-slate-700">
                        {m.count}/{m.goal}
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {/* 집 근처 공고 */}
        <section className="pt-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-title-3 font-semibold tracking-[-0.02em] text-slate-900">
              <MapPin className="size-5 text-slate-700" aria-hidden />
              집 근처 공고
            </h2>
            <Link href={zzUrl("b", isNew, {})} className="flex h-11 items-center gap-0.5 text-body-2 font-medium text-slate-700">
              더 보기
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="mt-3 space-y-4">
            {nearRest.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        </section>
      </div>
      <TabBar v="b" isNew={isNew} />
      {useSheet && <UseSheet points={points} onClose={() => setUseSheet(false)} />}
    </div>
  );
}

const pct = (points: number) => Math.min(100, Math.round((points / COUPON.cost) * 100));

function Progress({ points }: { points: number }) {
  return (
    <span className="block h-2 overflow-hidden rounded-full bg-slate-100">
      <span className="zz-bar block h-full rounded-full bg-slate-800" style={{ width: `${pct(points)}%` }} />
    </span>
  );
}

/** 홈 맨 위 한 줄: 자격증 쿠폰까지 남은 포인트와 막대. */
function CouponStrip({ points, onOpen }: { points: number; onOpen: () => void }) {
  const left = Math.max(0, COUPON.cost - points);
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-card bg-white px-5 py-4 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-body-2 font-medium text-slate-600">{left ? `${n(left)}P 더 모으면` : "모은 교육포인트로"}</span>
        <span className="mt-0.5 block text-body-1 font-semibold text-slate-900">자격증 쿠폰으로 바꿔요</span>
        <span className="mt-2 block">
          <Progress points={points} />
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
    </button>
  );
}

/** 끌 수 있는 이력서 권유(고워크 홈 맨 위 "채울 때마다 포인트 주는 / 이력서 완성해요"를 빌림). 회원의 다음 할 일은 첨삭(설계안 AI 첨삭 1,000P). X 는 이 탭이 열린 동안만 기억한다. */
const NUDGE_OFF = "zz-b-nudge-off";
function ResumeNudge() {
  const off = useSyncExternalStore(subscribe, () => read(NUDGE_OFF) === "1", () => false);
  if (off) return null;
  return (
    <div className="relative rounded-card bg-white">
      {/* 그림 없이 글자만(12/2): 첫 화면 그림은 오늘의 추천 한 점 */}
      <Link href="/resume" className="flex items-center gap-4 py-4 pr-14 pl-5">
        <span className="min-w-0 flex-1">
          <span className="block text-body-2 font-medium text-slate-600">첨삭 받으면 1,000P</span>
          <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">이력서 한 번 다듬어요</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() => write(NUDGE_OFF, "1")}
        aria-label="이력서 권유 닫기"
        className="absolute top-1/2 right-2 flex size-11 -translate-y-1/2 items-center justify-center text-slate-500"
      >
        <X className="size-5" aria-hidden />
      </button>
    </div>
  );
}

/** 확정안 쓰는 곳 두 곳(12/4 사용자 결정). 둘 다 1만P 단위 */
const USE_UNIT = 10_000;
const USE_PLACES = [
  { label: "민간자격증 발급비", org: "한직훈", icon: Award },
  { label: "학점은행제 수강료", org: "한평생원격교육원", icon: GraduationCap },
];

/**
 * 확정안 쓰는 곳 본문(12/4): 두 곳 줄마다 "쓰기" → 쓸 만큼 고르기(1만P씩, 쓸 수 있는 만큼까지) → 다 쓴 화면.
 * 시안이라 실제 잔액은 줄이지 않고, 다 쓴 화면의 잔액 줄에서만 남는 교육포인트를 보인다. 시트를 닫았다 열면 처음부터.
 */
function FinalUse({ points }: { points: number }) {
  const usable = Math.floor(points / USE_UNIT) * USE_UNIT;
  const toNext = USE_UNIT - (points % USE_UNIT);
  const [pick, setPick] = useState<number | null>(null);
  const [amount, setAmount] = useState(USE_UNIT);
  const [done, setDone] = useState(false);
  const place = pick === null ? null : USE_PLACES[pick];
  const reset = () => {
    setPick(null);
    setDone(false);
    setAmount(USE_UNIT);
  };
  const head = (p: (typeof USE_PLACES)[number]) => (
    <>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
        <p.icon className="size-7 text-slate-800" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-1 font-semibold break-keep text-slate-900">{p.label}</span>
        <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{p.org}에서 써요</span>
      </span>
    </>
  );

  // 잔액 줄은 쓰고 나면 남은 만큼으로 바뀐다
  const balance = (
    <p className="mt-5 flex items-baseline justify-between">
      <span className="text-body-1 text-slate-700">내 교육포인트</span>
      <span className="text-title-2 font-bold text-slate-900">{n(points - (done ? amount : 0))}P</span>
    </p>
  );

  if (place && done)
    return (
      <>
      {balance}
      <div aria-live="polite" className="zz-swap mt-4">
        <div className="flex flex-col items-center rounded-card bg-baro-field px-5 py-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-slate-800 text-white">
            <Check className="size-6" strokeWidth={2.6} aria-hidden />
          </span>
          <p className="mt-3 text-title-3 font-semibold text-slate-900">{n(amount)}P를 썼어요</p>
          <p className="mt-1 text-body-2 break-keep text-slate-700">
            {place.org}에서 {place.label}를 낼 때 {n(amount)}원이 빠져요
          </p>
        </div>
        <button type="button" onClick={reset} className="mt-4 h-13 w-full rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800">
          쓰는 곳 다시 보기
        </button>
      </div>
      </>
    );

  if (place)
    return (
      <>
      {balance}
      <div className="zz-swap mt-4 rounded-card border border-border p-5">
        <div className="flex items-center gap-4">{head(place)}</div>
        <div className="mt-5 flex items-center justify-between">
          <span className="text-body-1 text-slate-700">쓸 교육포인트</span>
          <span className="flex items-center gap-2">
            <button type="button" aria-label="1만P 줄이기" disabled={amount <= USE_UNIT} onClick={() => setAmount((a) => a - USE_UNIT)} className="flex size-11 items-center justify-center rounded-full border border-slate-300 text-slate-800 disabled:text-slate-300">
              <Minus className="size-5" aria-hidden />
            </button>
            <span aria-live="polite" className="min-w-22 text-center text-title-3 font-semibold text-slate-900">
              {n(amount)}P
            </span>
            <button type="button" aria-label="1만P 늘리기" disabled={amount + USE_UNIT > usable} onClick={() => setAmount((a) => a + USE_UNIT)} className="flex size-11 items-center justify-center rounded-full border border-slate-300 text-slate-800 disabled:text-slate-300">
              <Plus className="size-5" aria-hidden />
            </button>
          </span>
        </div>
        <p className="mt-2 text-right text-body-2 text-slate-600">남는 교육포인트 {n(points - amount)}P</p>
        <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
          <button type="button" onClick={reset} className="h-13 rounded-xl border border-slate-300 px-5 text-body-1 font-medium text-slate-800">
            뒤로
          </button>
          <button type="button" onClick={() => setDone(true)} className="h-13 rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            {n(amount)}P 쓰기
          </button>
        </div>
      </div>
      </>
    );

  return (
    <>
      {balance}
      {usable ? (
        <p className="mt-1 flex items-baseline justify-between text-body-2 text-slate-700">
          지금 쓸 수 있는 교육포인트
          <span className="font-semibold text-slate-900">{n(usable)}P</span>
        </p>
      ) : (
        <p className="mt-1 text-body-2 text-slate-700">{n(toNext)}P 더 모으면 쓸 수 있어요</p>
      )}
      <ul className="mt-4 divide-y divide-border rounded-card border border-border px-5">
        {USE_PLACES.map((p, i) => (
          <li key={p.label} className="flex items-center gap-4 py-4">
            {head(p)}
            <button
              type="button"
              disabled={!usable}
              onClick={() => setPick(i)}
              // 연한 파랑 채운 단추(12/4): 홈 출석(테두리 알약)과 갈리게, 다음 단계 파란 "○P 쓰기"와 이어지게
              className="h-11 shrink-0 rounded-xl bg-baro-blue-50 px-4 text-body-2 font-semibold text-baro-blue disabled:bg-slate-100 disabled:font-medium disabled:text-slate-500"
            >
              쓰기
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * 포인트 쓰는 곳: 설계안의 한 가지(자격증 쿠폰)만. 시안이라 바꾸기는 하지 않는다.
 * final = 확정안 홈(12/4): 민간자격증 발급비 · 학점은행제 수강료 두 곳에 1만P 단위로 쓴다(사용자 결정). 확정안엔 이번 주 미션이 없어 모으는 길에서 뺀다.
 */
export function UseSheet({ points, onClose, final = false }: { points: number; onClose: () => void; final?: boolean }) {
  const left = Math.max(0, COUPON.cost - points);
  return (
    <SheetFrame label="교육포인트 쓰는 곳" onClose={onClose} className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
      <>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-title-3 font-semibold text-slate-900">교육포인트 쓰는 곳</h2>
            <p className="mt-1 text-body-2 break-keep text-slate-600">
              {final ? "모은 교육포인트는 1만P 단위로 아래 두 곳에서 쓸 수 있어요. 1P는 1원이에요." : "모은 교육포인트는 자격증 쿠폰으로 바꿀 수 있어요. 1P는 1원이에요."}
            </p>
          </div>
          <button type="button" onClick={close} aria-label="닫기" className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-600">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        {!final && (
          <p className="mt-5 flex items-baseline justify-between">
            <span className="text-body-1 text-slate-700">내 교육포인트</span>
            <span className="text-title-2 font-bold text-slate-900">{n(points)}P</span>
          </p>
        )}
        {final ? (
          <FinalUse points={points} />
        ) : (
        <div className="mt-4 rounded-card border border-border p-5">
          <div className="flex items-center gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
              <Award className="size-7 text-slate-800" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{COUPON.label}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">
                <span className="font-semibold text-slate-900">{n(COUPON.cost)}P</span> · {COUPON.where}
              </span>
            </span>
          </div>
          <div className="mt-4">
            <Progress points={points} />
          </div>
          <p className="mt-2 text-body-2 text-slate-700">{left ? `${n(left)}P 더 모으면 바꿀 수 있어요` : "지금 바꿀 수 있어요"}</p>
          <button type="button" disabled className="mt-4 h-13 w-full rounded-xl bg-slate-200 text-body-1 font-medium text-slate-500">
            {left ? "아직 바꿀 수 없어요" : "쿠폰으로 바꾸기"}
          </button>
        </div>
        )}
        <p className="mt-4 text-body-2 break-keep text-slate-600">교육포인트는 출석 · {!final && "이번 주 미션 · "}공고 찜 · 지원으로 모여요.</p>
      </>
      )}
    </SheetFrame>
  );
}

/**
 * 오늘의 추천 카드: 맞춤 공고 2건과 "모두 보기". B 홈과 확정안(final, 12/4) 홈이 함께 쓴다.
 * 확정안은 연회색 바탕 위에 B 그대로 흰 카드로 놓는다.
 */
export function TodayPick({ v, isNew, matched, className }: { v: string; isNew: boolean; matched: Row[]; className?: string }) {
  // 과제("집 근처 요양보호사 공고 찾아 지원")의 답이 첫 화면에 보이게, 추천 카드 안에 맞춤 공고 2건을 바로 둔다(12/2).
  const top = isNew ? [] : matched.slice(0, 2);
  return (
    <section className={cn("rounded-card bg-white p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-body-2 font-medium text-slate-600">오늘의 추천</p>
          <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
            {isNew ? (
              <>
                집 근처 일자리를
                <br />
                골라 드려요
              </>
            ) : (
              <>
                김영희님께 맞는
                <br />
                공고 {matched.length}건이 왔어요
              </>
            )}
          </h1>
        </div>
        <span className="flex size-18 shrink-0 items-center justify-center rounded-full bg-baro-field [&>svg]:size-11">
          <ServiceIcon id="jobs" />
        </span>
      </div>
      {top.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {top.map((job) => (
            <li key={job.id}>
              <Link href={`/zz-home/${v}/jobs/${job.id}`} className="flex items-center gap-3 py-3.5">
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</span>
                  <span className="mt-0.5 block truncate text-body-2 text-slate-600">
                    집에서 약 {job.km}km · {job.salaryType} <span className="font-semibold text-slate-900">{job.salary}</span>
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={isNew ? "/onboarding/profile" : zzUrl(v, isNew, { c: "care_worker", s: "rec" })}
        className="mt-4 flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
      >
        {isNew ? "희망 지역 · 직종 고르기" : `추천 공고 ${matched.length}건 모두 보기`}
        <ArrowRight className="size-5" aria-hidden />
      </Link>
    </section>
  );
}
