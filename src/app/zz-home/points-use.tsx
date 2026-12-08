"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Coin } from "./activity";
import { BackButton } from "./detail";
import { Art } from "./duck";
import { SheetFrame } from "./motion";
import { read, subscribe, write } from "./toast";
import { AmountTags, USE_PLACES, USE_UNIT } from "./variant-b";

/*
  확정안 교육포인트 쓰기(12/7). 마이 · 교육포인트 내역 · 홈 쓰는 곳 시트의 "쓰기"가 여기로.
  쓰는 곳 고르기 → 얼마나 쓸지(쓰는 곳마다 정해진 금액 중에서, USE_PLACES amounts) → 사용 신청.
  12/8: 할인권 번호를 주지 않고, 신청하면 그 기관 상담사가 연락해 상담하면서 포인트만큼 빼 준다.
  한평생원격교육원(학점은행제)은 국가자격증 과정이라 상담이 꼭 필요하다고 따로 알린다(MUST_TALK).
  상담하려면 이름 · 휴대폰 번호가 그 기관으로 가니, 신청 전에 제3자 제공 동의를 받는다(12/8, 앱스토어 심사 지침 5.1.2(i) · 개인정보보호법).
  동의는 페이지가 아니라 "상담 신청하기"를 누르면 올라오는 확인 시트(ConfirmSheet)에서 받는다(12/8 사용자 결정: 금액 고르기는 페이지, 확인만 시트).
  시트를 열 때마다 동의를 새로 받는다. 보관 기간 문구는 시안 예시라 운영 전 확인이 필요하다.
  신청은 sessionStorage(zz-point-requests)에 쌓아 확정안 잔액(마이 · 홈)에서 빼고, 교육포인트 내역에 보인다.
*/
export type PointRequest = { id: string; place: string; amount: number; date: string };
const REQUEST_KEY = "zz-point-requests";
const EMPTY = "[]";

export function usePointRequests(): PointRequest[] {
  const raw = useSyncExternalStore(subscribe, () => read(REQUEST_KEY) ?? EMPTY, () => EMPTY);
  return useMemo(() => JSON.parse(raw) as PointRequest[], [raw]);
}
/** 사용 신청한 교육포인트 합. 확정안 잔액에서 뺀다. */
export const useSpent = () => usePointRequests().reduce((sum, c) => sum + c.amount, 0);

const n = (v: number) => v.toLocaleString("ko-KR");
const ymd = (d: Date) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
const placeOf = (id: string) => USE_PLACES.find((p) => p.id === id) ?? USE_PLACES[0];
/** 쓰는 곳 한 줄 설명 */
const ABOUT: Record<string, string> = {
  cert: "민간자격증을 딸 때 내는 발급비에서 빠져요",
  credit: "학점은행제 과목 수강료에서 빠져요",
};
/** 상담이 꼭 필요한 곳(12/8): 학점은행제는 국가자격증 과정 */
const MUST_TALK: Record<string, string> = {
  credit: "한평생원격교육원 학점은행제는 국가자격증 과정이라 상담이 꼭 필요해요.",
};

export function PointsUse({ points, start }: { points: number; start?: string }) {
  const usable = Math.floor(points / USE_UNIT) * USE_UNIT;
  const [pick, setPick] = useState<string | null>(USE_PLACES.some((p) => p.id === start) ? start! : null);
  const [step, setStep] = useState<"place" | "amount">(pick ? "amount" : "place");
  const [amount, setAmount] = useState(USE_UNIT);
  const [confirm, setConfirm] = useState(false);
  const [got, setGot] = useState<PointRequest | null>(null);
  const back = "/zz-home/final/my/points";

  if (got) return <Done request={got} />;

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
                  <Art name={p.art} className="size-12 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-semibold break-keep text-slate-900">{p.label}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
                      {p.org} · {ABOUT[p.id]}
                    </span>
                    <AmountTags amounts={p.amounts} className="mt-2" />
                    {MUST_TALK[p.id] && <span className="mt-2 block text-body-3 font-semibold break-keep text-slate-700">국가자격증 과정이라 상담이 꼭 필요해요</span>}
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

  // 쓰는 곳마다 정해진 금액(12/7). 가진 포인트보다 큰 금액은 보여 주되 누를 수 없다
  const options = place.amounts.map((v) => v * USE_UNIT);
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
      {header}
      <div className="flex-1 space-y-4 px-5 pb-6">
        <h1 className="px-1 pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">얼마나 쓸까요?</h1>
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center gap-4">
            <Art name={place.art} className="size-12 shrink-0" />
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
            신청하면 {place.org} 상담사가 연락 드려요. 상담하면서 {place.label}에서 {n(amount)}원을 빼 드려요.
          </p>
          {MUST_TALK[place.id] && <p className="mt-3 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold break-keep text-slate-800">{MUST_TALK[place.id]}</p>}
        </section>
      </div>
      {bar(`${n(amount)}P 쓰고 상담 신청하기`, () => setConfirm(true))}
      {confirm && (
        <ConfirmSheet
          place={place}
          amount={amount}
          onClose={() => setConfirm(false)}
          onSubmit={() => {
            const now = new Date();
            const c: PointRequest = { id: `k${now.getTime()}`, place: place.id, amount, date: ymd(now) };
            write(REQUEST_KEY, JSON.stringify([c, ...JSON.parse(read(REQUEST_KEY) ?? EMPTY)]));
            setGot(c);
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}

/** 신청 확인 시트(12/8): 상담 필수 안내 + 제3자 제공 동의. 체크해야 "동의하고 신청하기"가 켜진다 */
function ConfirmSheet({ place, amount, onClose, onSubmit }: { place: (typeof USE_PLACES)[number]; amount: number; onClose: () => void; onSubmit: () => void }) {
  const [agree, setAgree] = useState(false);
  return (
    <SheetFrame label="교육포인트 사용 신청" onClose={onClose} className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold break-keep text-slate-900">
            {place.org}에 {n(amount)}P 사용을 신청할까요?
          </h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">신청하면 상담사가 연락 드려요. 상담하면서 {place.label}에서 {n(amount)}원을 빼 드려요.</p>
          {MUST_TALK[place.id] && <p className="mt-3 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold break-keep text-slate-800">{MUST_TALK[place.id]}</p>}

          <button type="button" role="checkbox" aria-checked={agree} onClick={() => setAgree(!agree)} className="mt-5 flex w-full items-start gap-3 text-left">
            <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border-2", agree ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
              {agree && <Check className="size-4" strokeWidth={3} aria-hidden />}
            </span>
            <span className="text-body-1 font-semibold break-keep text-slate-900">[필수] 개인정보 제3자 제공에 동의해요</span>
          </button>
          <dl className="mt-3 space-y-1.5 rounded-xl bg-baro-field px-4 py-3 text-body-2">
            {[
              ["받는 곳", place.org],
              ["쓰는 곳", "교육포인트 사용 상담 · 연락"],
              ["주는 정보", "이름 · 휴대폰 번호 · 신청한 교육포인트"],
              ["보관 기간", "상담을 마치면 바로 지워요"],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-3">
                <dt className="w-18 shrink-0 text-slate-600">{k}</dt>
                <dd className="min-w-0 font-medium break-keep text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-body-3 break-keep text-slate-600">동의하지 않을 수 있어요. 다만 동의하지 않으면 상담 신청을 할 수 없어요.</p>

          <div className="mt-6 grid grid-cols-[1fr_2fr] gap-2">
            <button type="button" onClick={close} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              취소
            </button>
            <button type="button" disabled={!agree} onClick={onSubmit} className="h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
              동의하고 신청하기
            </button>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/** 사용 신청 한 건: 다 쓴 화면과 교육포인트 내역이 함께 쓴다. */
export function RequestCard({ request, className }: { request: PointRequest; className?: string }) {
  const place = placeOf(request.place);
  return (
    <div className={cn("rounded-card border border-border bg-white p-5", className)}>
      <p className="text-body-2 text-slate-600">
        {place.org} · {place.label}
      </p>
      <p className="mt-1 text-title-2 font-bold text-slate-900">{n(request.amount)}P 사용 신청</p>
      <p className="mt-2 text-body-2 break-keep text-slate-600">{request.date} 신청 · 상담사가 연락 드려요</p>
    </div>
  );
}

function Done({ request }: { request: PointRequest }) {
  const place = placeOf(request.place);
  const how = [`${place.org} 상담사가 가입한 휴대폰 번호로 연락 드려요`, `상담하면서 ${place.label}를 안내받아요`, `낼 돈에서 ${n(request.amount)}원이 빠져요`];
  return (
    <div className="zz-swap mx-auto flex min-h-dvh max-w-xl flex-col bg-white px-5 pt-[calc(2.5rem+env(safe-area-inset-top))]">
      <Art name="headset" priority className="size-24" />
      <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] text-slate-900">신청했어요. 상담 연락 드릴게요</h1>
      <p className="mt-3 text-body-1 break-keep text-slate-700">교육포인트 {n(request.amount)}P를 {place.label}에 쓰기로 했어요.</p>
      {MUST_TALK[place.id] && <p className="mt-4 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold break-keep text-slate-800">{MUST_TALK[place.id]}</p>}
      <RequestCard request={request} className="mt-5" />
      <h2 className="mt-6 text-body-1 font-semibold text-slate-900">이렇게 진행돼요</h2>
      <ol className="mt-3 space-y-2.5">
        {how.map((h, i) => (
          <li key={h} className="flex items-start gap-3 text-body-1 break-keep text-slate-800">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-2 font-semibold text-slate-700">{i + 1}</span>
            <span className="pt-0.5">{h}</span>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-body-2 break-keep text-slate-600">신청한 내역은 마이 › 교육포인트에서 다시 볼 수 있어요.</p>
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
