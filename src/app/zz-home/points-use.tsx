"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { Coin } from "./activity";
import { BackButton } from "./detail";
import { Art } from "./duck";
import { read, subscribe, write } from "./toast";
import { USE_PLACES, USE_UNIT } from "./variant-b";

/*
  확정안 교육포인트 쓰기(12/7). 마이 · 교육포인트 내역 · 홈 쓰는 곳 시트의 "쓰기"가 여기로.
  쓰는 곳 고르기 → 얼마나 쓸지(쓰는 곳마다 정해진 금액 중에서, AMOUNTS) → 할인권 받기.
  웹사이트 교육포인트 화면의 "할인권으로 쓰는 기능은 곧 열려요"를 앱에서 먼저 그려 본 것: 포인트만큼 원이 빠지는 할인권 번호를 주고,
  기관 누리집에서 낼 때 번호를 넣는다. 할인권 번호 · 기한(받은 날부터 90일)은 시안 예시다.
  받은 할인권은 sessionStorage(zz-coupons)에 쌓아 확정안 잔액(마이 · 홈)에서 빼고, 교육포인트 내역에 보인다.
*/
export type Coupon = { id: string; place: string; amount: number; code: string; date: string; until: string };
const COUPON_KEY = "zz-coupons";
const EMPTY = "[]";

export function useCoupons(): Coupon[] {
  const raw = useSyncExternalStore(subscribe, () => read(COUPON_KEY) ?? EMPTY, () => EMPTY);
  return useMemo(() => JSON.parse(raw) as Coupon[], [raw]);
}
/** 할인권으로 쓴 교육포인트 합. 확정안 잔액에서 뺀다. */
export const useSpent = () => useCoupons().reduce((sum, c) => sum + c.amount, 0);

const n = (v: number) => v.toLocaleString("ko-KR");
const ymd = (d: Date) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
const placeOf = (id: string) => USE_PLACES.find((p) => p.id === id) ?? USE_PLACES[0];
/**
 * 쓰는 곳마다 고를 수 있는 금액(12/7): 민간자격증 발급비는 1 · 2만P, 학점은행제 수강료는 1 · 3 · 5 · 7 · 10만P.
 * 가진 포인트보다 큰 금액은 보여 주되 누를 수 없다
 */
const AMOUNTS: Record<string, number[]> = { cert: [1, 2].map((v) => v * USE_UNIT), credit: [1, 3, 5, 7, 10].map((v) => v * USE_UNIT) };
/** 쓰는 곳 한 줄 설명 */
const ABOUT: Record<string, string> = {
  cert: "민간자격증을 딸 때 내는 발급비에서 빠져요",
  credit: "학점은행제 과목 수강료에서 빠져요",
};

export function PointsUse({ points, start }: { points: number; start?: string }) {
  const usable = Math.floor(points / USE_UNIT) * USE_UNIT;
  const [pick, setPick] = useState<string | null>(USE_PLACES.some((p) => p.id === start) ? start! : null);
  const [step, setStep] = useState<"place" | "amount">(pick ? "amount" : "place");
  const [amount, setAmount] = useState(USE_UNIT);
  const [got, setGot] = useState<Coupon | null>(null);
  const back = "/zz-home/final/my/points";

  if (got) return <Done coupon={got} />;

  const place = pick ? placeOf(pick) : null;
  const header = (
    <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center">
        {step === "amount" && !start ? (
          <button type="button" onClick={() => setStep("place")} className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
            <ChevronLeft className="size-6" aria-hidden />
            뒤로
          </button>
        ) : (
          <BackButton fallback={back} />
        )}
      </div>
    </header>
  );
  const bar = (label: string, onClick: () => void, disabled = false) => (
    <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <button type="button" disabled={disabled} onClick={onClick} className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
        {label}
      </button>
    </div>
  );

  if (step === "place" || !place)
    return (
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
        {header}
        <div className="flex-1 space-y-4 px-5 pb-6">
          <h1 className="px-1 pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">교육포인트를 어디에 쓸까요?</h1>
          <section className="rounded-card bg-white p-5">
            <p className="flex items-baseline justify-between">
              <span className="text-body-1 text-slate-700">내 교육포인트</span>
              <span className="flex items-center gap-1.5 text-title-2 font-bold text-slate-900">
                <Coin className="size-6" />
                {n(points)}P
              </span>
            </p>
            <p className="mt-1 flex items-baseline justify-between text-body-2 text-slate-700">
              {usable ? (
                <>
                  지금 쓸 수 있는 교육포인트
                  <span className="font-semibold text-slate-900">{n(usable)}P</span>
                </>
              ) : (
                `${n(USE_UNIT - (points % USE_UNIT))}P 더 모으면 쓸 수 있어요`
              )}
            </p>
            <p className="mt-3 rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-700">1만P부터 쓸 수 있어요. 1P는 1원이에요.</p>
          </section>
          <div role="radiogroup" aria-label="쓰는 곳" className="space-y-3">
            {USE_PLACES.map((p) => {
              const on = pick === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!usable}
                  onClick={() => {
                    setPick(p.id);
                    setAmount(USE_UNIT);
                  }}
                  className={cn("flex w-full items-center gap-4 rounded-card border-2 bg-white p-5 text-left", on ? "border-slate-800" : "border-transparent")}
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                    <p.icon className="size-7 text-slate-800" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-semibold break-keep text-slate-900">{p.label}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
                      {p.org} · {ABOUT[p.id]}
                    </span>
                    <span className="mt-1 block text-body-2 font-semibold text-slate-800">{p.amounts}</span>
                  </span>
                  <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border-2", on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
                    {on && <Check className="size-4" strokeWidth={3} aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {bar("다음", () => setStep("amount"), !pick || !usable)}
      </div>
    );

  const options = AMOUNTS[place.id];
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
      {header}
      <div className="flex-1 space-y-4 px-5 pb-6">
        <h1 className="px-1 pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">얼마나 쓸까요?</h1>
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
              <place.icon className="size-7 text-slate-800" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{place.label}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">{place.org}에서 써요</span>
            </span>
            <button type="button" onClick={() => setStep("place")} className="h-11 shrink-0 px-2 text-body-2 font-medium text-slate-700">
              바꾸기
            </button>
          </div>
        </section>

        <section className="rounded-card bg-white p-5">
          <p className="text-body-1 font-semibold text-slate-900">쓸 교육포인트</p>
          <p className="mt-0.5 text-body-2 text-slate-600">지금 {n(usable)}P까지 쓸 수 있어요.</p>
          <div role="radiogroup" aria-label="쓸 교육포인트" className="mt-3 grid grid-cols-3 gap-2">
            {options.map((v) => {
              const on = amount === v;
              const short = v > points;
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={short}
                  onClick={() => setAmount(v)}
                  className={cn("h-14 rounded-xl border text-body-1", on ? "border-slate-800 font-semibold text-slate-900" : short ? "border-slate-200 bg-slate-50 font-medium text-slate-400" : "border-slate-300 font-medium text-slate-800")}
                >
                  {n(v / USE_UNIT)}만P
                </button>
              );
            })}
          </div>
          <dl className="mt-5 space-y-2 rounded-xl bg-baro-field px-4 py-4 text-body-2">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">할인받는 돈</dt>
              <dd className="font-semibold text-slate-900">{n(amount)}원</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">쓰고 남는 교육포인트</dt>
              <dd className="font-semibold text-slate-900">{n(points - amount)}P</dd>
            </div>
          </dl>
          <p className="mt-3 text-body-2 break-keep text-slate-600">
            {n(amount)}원짜리 할인권을 드려요. {place.org}에서 {place.label}를 낼 때 할인권 번호를 넣으면 그만큼 빠져요.
          </p>
        </section>
      </div>
      {bar(`${n(amount)}P 쓰고 할인권 받기`, () => {
        const now = new Date();
        const until = new Date(now);
        until.setDate(until.getDate() + 90);
        const digits = String(now.getTime()).slice(-8);
        const c: Coupon = { id: `k${now.getTime()}`, place: place.id, amount, code: `BARO-${digits.slice(0, 4)}-${digits.slice(4)}`, date: ymd(now), until: ymd(until) };
        write(COUPON_KEY, JSON.stringify([c, ...JSON.parse(read(COUPON_KEY) ?? EMPTY)]));
        setGot(c);
        window.scrollTo({ top: 0 });
      })}
    </div>
  );
}

/** 할인권 한 장: 다 쓴 화면과 교육포인트 내역이 함께 쓴다. */
export function CouponCard({ coupon, className }: { coupon: Coupon; className?: string }) {
  const place = placeOf(coupon.place);
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("rounded-card border border-border bg-white p-5", className)}>
      <p className="text-body-2 text-slate-600">
        {place.org} · {place.label}
      </p>
      <p className="mt-1 text-title-2 font-bold text-slate-900">{n(coupon.amount)}원 할인권</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-baro-field py-2 pr-2 pl-4">
        <span className="min-w-0">
          <span className="block text-body-3 text-slate-600">할인권 번호</span>
          <span className="block text-body-1 font-semibold tracking-wide whitespace-nowrap text-slate-900">{coupon.code}</span>
        </span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(coupon.code).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-body-2 font-medium text-slate-800"
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span aria-live="polite">{copied ? "복사했어요" : "번호 복사"}</span>
        </button>
      </div>
      <p className="mt-3 text-body-2 text-slate-600">{coupon.until}까지 쓸 수 있어요</p>
    </div>
  );
}

function Done({ coupon }: { coupon: Coupon }) {
  const place = placeOf(coupon.place);
  const how = [`${place.org} 누리집이나 앱에 들어가요`, `${place.label}를 낼 때 "할인권"에 번호를 넣어요`, `${n(coupon.amount)}원이 빠진 금액만 내요`];
  return (
    <div className="zz-swap mx-auto flex min-h-dvh max-w-xl flex-col bg-white px-5 pt-[calc(2.5rem+env(safe-area-inset-top))]">
      <Art name="coupon" priority className="size-24" />
      <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] text-slate-900">할인권을 받았어요</h1>
      <p className="mt-3 text-body-1 break-keep text-slate-700">교육포인트 {n(coupon.amount)}P를 썼어요.</p>
      <CouponCard coupon={coupon} className="mt-5" />
      <h2 className="mt-6 text-body-1 font-semibold text-slate-900">이렇게 써요</h2>
      <ol className="mt-3 space-y-2.5">
        {how.map((h, i) => (
          <li key={h} className="flex items-start gap-3 text-body-1 break-keep text-slate-800">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-2 font-semibold text-slate-700">{i + 1}</span>
            <span className="pt-0.5">{h}</span>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-body-2 break-keep text-slate-600">받은 할인권은 마이 › 교육포인트에서 다시 볼 수 있어요.</p>
      <div className="sticky bottom-0 mt-auto space-y-2 bg-white pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <Link href="/zz-home/final/my/points" className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          교육포인트 보기
        </Link>
        <Link href="/zz-home/final" className="flex h-14 items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
          홈으로
        </Link>
      </div>
    </div>
  );
}
