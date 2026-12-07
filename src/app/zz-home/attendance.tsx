"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { STREAK } from "./activity";
import { BackButton } from "./detail";
import { FinalDuck } from "./duck";
import { CHECK_IN, checkIn, useCheckedIn } from "./toast";

/*
  확정안 출석 체크(12/7). 홈 출석 단추 · 마이 교육포인트 칸에서 온다.
  - 위: 이번 주 출석한 날만큼 자란 오리(홈 다음 할 일 카드와 같은 그림 · 단계) + 오늘 출석 단추(300P, 포인트 설계안)
  - 이번 주 도장 일곱 칸(B 출석 도장판과 같은 모양) + 7일 모두 출석 보너스 1,000P(설계안 "7일 연속 출석")까지 남은 날
  - 이번 달 달력: 오늘 전 날은 모두 출석한 것으로 둔다(예시 회원 김영희 - 활동 기록의 "매일 출석"과 맞춘다)
  출석은 홈과 같은 값(toast.tsx zz-checkin)을 쓴다. 여기서 출석해도 홈 단추가 "출석 완료"로 바뀐다.
*/
const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const WEEK_BONUS = 1_000;
/** 홈 다음 할 일 카드와 같은 단계: 이번 주 출석한 날 0 · 1~2 · 3~4 · 5~6 · 7 */
const DUCK_BY_DAYS = [0, 1, 1, 2, 2, 3, 3, 4];
const DUCK_NAME = ["알", "알이 깨어나는 중", "아기 오리", "어린 오리", "다 자란 오리"];
/**
 * 위 그림 칸(12/7 "너무 아래 붙어 보이지 않게"): 칸 바닥에서 36px 위를 땅으로 두고 옅은 그림자 위에 세운다.
 * 크기는 홈 다음 할 일 카드(variant-a FIT_DUCK)의 1.25배라 단계마다 보이는 키가 100 → 130px 로 자란다. 그림 바닥(384 중 376)을 땅에 맞춘다
 */
const HERO = [205, 205, 194, 163, 146];
const GROUND = 36;
const n = (v: number) => v.toLocaleString("ko-KR");

export function Attendance() {
  const checked = useCheckedIn();
  const week = STREAK + (checked ? 1 : 0);
  const duck = DUCK_BY_DAYS[Math.min(week, 7)];
  const left = 7 - week;

  const now = new Date();
  const today = now.getDate();
  const month = now.getMonth() + 1;
  const lastDay = new Date(now.getFullYear(), month, 0).getDate();
  const offset = (new Date(now.getFullYear(), month - 1, 1).getDay() + 6) % 7;
  const monthCount = today - 1 + (checked ? 1 : 0);
  const cells = [...Array<null>(offset).fill(null), ...Array.from({ length: lastDay }, (_, i) => i + 1)];

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback="/zz-home/final" />
        </div>
      </header>

      <div className="space-y-4 px-5 pb-10">
        {/* 오늘 출석 */}
        <section className="rounded-card bg-white p-5">
          <div className="relative h-52 overflow-hidden rounded-card bg-[#EEF3FC]">
            <span aria-hidden className="absolute left-1/2 h-3 w-24 -translate-x-1/2 rounded-[50%] bg-[#1B2B4B]/10 blur-[3px]" style={{ bottom: GROUND - 6 }} />
            <FinalDuck key={duck} stage={duck} priority className="zz-swap absolute left-1/2 -translate-x-1/2" style={{ width: HERO[duck], height: HERO[duck], bottom: GROUND - (HERO[duck] * 8) / 384 }} />
            <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-1 text-body-3 font-semibold text-slate-700">{DUCK_NAME[duck]}</span>
          </div>
          <h1 className="mt-5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">
            {checked ? `오늘 출석했어요 · 이번 주 ${week}일째` : `오늘 출석하고 ${n(CHECK_IN)}P 받으세요`}
          </h1>
          <p className="mt-1 text-body-2 break-keep text-slate-700">
            {left > 0 ? `출석할수록 오리가 자라요. 이번 주 ${left}일 더 오면 ${n(WEEK_BONUS)}P를 더 드려요.` : "이번 주 7일 모두 출석했어요. 오리가 다 자랐어요."}
          </p>
          <button
            type="button"
            onClick={checkIn}
            disabled={checked}
            className="mt-5 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-100 disabled:font-medium disabled:text-slate-500"
          >
            {checked ? "오늘 출석 완료 · 내일 또 만나요" : `오늘 출석하기 · ${n(CHECK_IN)}P`}
          </button>
        </section>

        {/* 이번 주 도장 */}
        <section className="rounded-card bg-white p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-title-3 font-semibold text-slate-900">이번 주 출석</h2>
            <p className="text-body-2 text-slate-600">
              <span className="font-semibold text-slate-900">{week}</span> / 7일
            </p>
          </div>
          <ol className="mt-4 grid grid-cols-7 gap-1 text-center">
            {DAYS.map((d, i) => {
              const on = i < week;
              const isToday = i === STREAK;
              return (
                <li key={d} className="flex flex-col items-center gap-1.5">
                  <span className={cn("flex size-10 items-center justify-center rounded-full", on ? "bg-slate-800 text-white" : isToday ? "border-2 border-slate-800 text-slate-900" : "bg-slate-100 text-slate-400")}>
                    {on ? <Check className="size-5" strokeWidth={2.6} aria-hidden /> : <span className="text-body-3 font-medium">{i + 1}</span>}
                  </span>
                  <span className={cn("text-body-3", isToday ? "font-semibold text-slate-900" : "text-slate-600")}>{isToday ? "오늘" : d}</span>
                </li>
              );
            })}
          </ol>
          <ul className="mt-5 space-y-2 rounded-xl bg-baro-field px-4 py-4 text-body-2">
            <li className="flex justify-between gap-3">
              <span className="text-slate-700">매일 출석</span>
              <span className="font-semibold text-slate-900">{n(CHECK_IN)}P</span>
            </li>
            <li className="flex justify-between gap-3">
              <span className="text-slate-700">이번 주 7일 모두 출석</span>
              <span className="font-semibold text-slate-900">{n(WEEK_BONUS)}P 더</span>
            </li>
          </ul>
        </section>

        {/* 이번 달 달력 */}
        <section className="rounded-card bg-white p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-title-3 font-semibold text-slate-900">{month}월 출석</h2>
            <p className="text-body-2 text-slate-600">
              <span className="font-semibold text-slate-900">{monthCount}일</span> · {n(monthCount * CHECK_IN)}P 받았어요
            </p>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-y-2 text-center">
            {DAYS.map((d) => (
              <span key={d} className="pb-1 text-body-3 text-slate-500">
                {d}
              </span>
            ))}
            {cells.map((d, i) => {
              if (d === null) return <span key={`e${i}`} />;
              const on = d < today || (d === today && checked);
              const isToday = d === today;
              return (
                <span key={d} className="flex justify-center">
                  <span
                    aria-label={`${month}월 ${d}일${on ? " 출석" : ""}`}
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full text-body-2",
                      on ? "bg-slate-800 font-semibold text-white" : isToday ? "border-2 border-slate-800 font-semibold text-slate-900" : "text-slate-400",
                    )}
                  >
                    {d}
                  </span>
                </span>
              );
            })}
          </div>
        </section>
        <p className="px-1 text-body-3 break-keep text-slate-500">출석은 하루 한 번 할 수 있어요. 지난 출석 기록은 예시예요.</p>
      </div>
    </div>
  );
}
