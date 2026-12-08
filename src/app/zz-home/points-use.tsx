"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Coin } from "./activity";
import { BackButton } from "./detail";
import { Art } from "./duck";
import { read, subscribe, write } from "./toast";
import { AmountTags, USE_PLACES, USE_UNIT } from "./variant-b";

/*
  확정안 교육포인트 쓰기(12/7). 마이 · 교육포인트 내역 · 홈 쓰는 곳 시트의 "쓰기"가 여기로.
  쓰는 곳 고르기 → 얼마나 쓸지(쓰는 곳마다 정해진 금액 중에서, USE_PLACES amounts) → 사용 신청.
  12/8: 할인권 번호를 주지 않고, 신청하면 그 기관 상담사가 연락해 상담하면서 포인트만큼 빼 준다.
  상담이 꼭 필요한 이유를 쓰는 곳마다 알린다(MUST_TALK): 자격증은 발급비 안내, 학점은행제는 나라에서 운영하는 학위 제도.
  상담하려면 이름 · 휴대폰 번호가 그 기관으로 가니, 신청 전에 제3자 제공 동의를 받는다(12/8, 앱스토어 심사 지침 5.1.2(i) · 개인정보보호법).
  동의는 금액 화면 아래 칸에서 받고, 체크 전에는 신청 단추를 꺼 둔다(12/8: 확인 시트로 떼 봤다가 페이지로 되돌림).
  기관을 바꾸면 받는 곳이 달라지므로 동의를 다시 받는다. 보관 기간 문구는 시안 예시라 운영 전 확인이 필요하다.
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
  cert: "자격증을 딸 때 내는 발급비에서 빠져요",
  credit: "학점은행제 과목 수강료에서 빠져요",
};
/** 상담이 꼭 필요한 이유(12/8). short: 목록 · 완료 화면, full: 금액 화면 한 문장. 좁은 칸(큰 글씨)에서 "안내를 위해" · "상담이 꼭 필요해요"가 갈라지지 않게 붙여 둔다 */
const MUST_TALK: Record<string, { short: string; full: string }> = {
  cert: {
    short: "정확한 발급비 안내를\u00a0위해 상담이\u00a0꼭\u00a0필요해요",
    full: "자격증별 발급비와 절차를 정확히 안내해 드리기 위해, 신청하시면 담당\u00a0상담사가 연락드려 상담을 진행해요.",
  },
  credit: {
    short: "나라에서 운영하는 학위\u00a0제도라 상담이\u00a0꼭\u00a0필요해요",
    full: "학점은행제는 나라에서 운영하는 학위\u00a0제도이므로, 신청하시면 담당\u00a0상담사가 연락드려 상담을 진행해요.",
  },
};

export function PointsUse({ points, start }: { points: number; start?: string }) {
  const usable = Math.floor(points / USE_UNIT) * USE_UNIT;
  const [pick, setPick] = useState<string | null>(USE_PLACES.some((p) => p.id === start) ? start! : null);
  const [step, setStep] = useState<"place" | "amount">(pick ? "amount" : "place");
  const [amount, setAmount] = useState(USE_UNIT);
  const [agree, setAgree] = useState(false);
  const [open, setOpen] = useState(false);
  /** 동의 전에 신청 단추를 누른 횟수(말풍선 · 체크 상자 깜빡임을 다시 틀려고 key 로 쓴다). 1.8초(.zz-bubble 길이) 뒤 지운다.
      움직임 줄이기 설정에선 .zz-bubble 이 멈춰 animationend 가 오지 않아 타이머로 지운다 */
  const [nudge, setNudge] = useState<number | null>(null);
  useEffect(() => {
    if (nudge === null) return;
    const t = setTimeout(() => setNudge(null), 1800);
    return () => clearTimeout(t);
  }, [nudge]);
  const remind = () => {
    setNudge((v) => (v ?? 0) + 1);
    document.getElementById("zz-consent-box")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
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
  // blocked = 꺼져 있어도 누를 수 있게 두고(aria-disabled) 누르면 부른다. 동의 전 신청 단추가 "왜 안 눌리지?"가 되지 않게(12/8)
  const bar = (label: string, onClick: () => void, disabled = false, blocked?: () => void) => (
    <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {nudge !== null && (
        <span key={nudge} role="status" className="zz-bubble absolute bottom-full left-1/2 mb-1 origin-bottom -translate-x-1/2 rounded-full bg-slate-800 px-4 py-2 text-body-2 font-semibold whitespace-nowrap text-white shadow-md">
          개인정보 제공에 동의해 주세요
          <span className="absolute top-full left-1/2 -mt-[3px] size-2 -translate-x-1/2 rotate-45 bg-slate-800" />
        </span>
      )}
      <button
        type="button"
        disabled={disabled && !blocked}
        aria-disabled={disabled || undefined}
        onClick={disabled ? blocked : onClick}
        className={cn("h-14 w-full rounded-xl text-body-1 font-semibold", disabled ? "bg-slate-200 text-slate-500" : "bg-baro-blue text-white")}
      >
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
                    setAgree(false);
                  }}
                  className={cn("flex w-full items-center gap-4 rounded-card border-2 bg-white p-5 text-left [html[data-zz-big]_&]:flex-wrap [html[data-zz-big]_&]:gap-y-2", on ? "border-slate-800" : "border-transparent")}
                >
                  {/* 큰 글씨(12/8): 금액 화면 카드처럼 그림과 고름 동그라미를 윗줄 양끝에, 글자는 아랫줄 전체 폭으로 */}
                  <Art name={p.art} className="size-12 shrink-0" />
                  <span className="min-w-0 flex-1 [html[data-zz-big]_&]:order-last [html[data-zz-big]_&]:basis-full">
                    <span className="block text-body-1 font-semibold break-keep text-slate-900">{p.label}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
                      {p.org} · {ABOUT[p.id]}
                    </span>
                    <AmountTags amounts={p.amounts} className="mt-2" />
                    {MUST_TALK[p.id] && <span className="mt-2 block text-body-3 font-semibold break-keep text-slate-700">{MUST_TALK[p.id].short}</span>}
                  </span>
                  <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border-2 [html[data-zz-big]_&]:ml-auto", on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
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
          {/* 큰 글씨(12/8): 그림 · 글자 · 바꾸기가 한 줄이면 "한평생원격교/육원"처럼 끊기니, 그림과 바꾸기를 윗줄 양끝에 두고 글자는 아랫줄 전체 폭으로 */}
          <div className="flex items-center gap-4 [html[data-zz-big]_&]:flex-wrap [html[data-zz-big]_&]:gap-y-2">
            <Art name={place.art} className="size-12 shrink-0" />
            <span className="min-w-0 flex-1 [html[data-zz-big]_&]:order-last [html[data-zz-big]_&]:basis-full">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{place.label}</span>
              <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{place.org}에서 써요</span>
            </span>
            <button type="button" onClick={() => setStep("place")} className="h-11 shrink-0 px-2 text-body-2 font-medium text-slate-700 [html[data-zz-big]_&]:ml-auto">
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
          {/* 12/8 "간결하게": 요약 두 줄은 짧은 이름으로, 긴 설명 문장 · 회색 상자는 두 줄 안내로 줄였다(기관 이름은 위 카드에 있다) */}
          <dl className="mt-5 space-y-2 rounded-xl bg-baro-field px-4 py-4 text-body-2">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">할인</dt>
              <dd className="font-semibold text-slate-900">{n(amount)}원</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">남는 포인트</dt>
              <dd className="font-semibold text-slate-900">{n(points - amount)}P</dd>
            </div>
          </dl>
          {/* 12/8 "한 문장으로 · 구어체 말고 조금 풀어서": 상담 필수 이유와 연락 안내를 한 문장에 */}
          <p className={cn("mt-3 text-body-2 break-keep", MUST_TALK[place.id] ? "font-semibold text-slate-900" : "text-slate-600")}>
            {MUST_TALK[place.id]?.full ?? "신청하면 상담사가 연락 드려요."}
          </p>
        </section>

        {/* 제3자 제공 동의(12/8): 시트로 떼 봤다가 페이지로 되돌림. 체크해야 아래 신청 단추가 켜진다.
            내용은 "보기"를 눌러야 펼친다. 높이는 grid-rows 0fr → 1fr 로 부드럽게 */}
        <section id="zz-consent-box" className="rounded-card bg-white px-5 py-3">
          {/* "내용 보기"는 동의 줄 오른쪽 끝에(12/8). 한 줄에 다 안 들어가는 좁은 화면에선 문구를 꺾지 않고 "내용 보기"만 아랫줄 오른쪽으로 내려간다 */}
          <div className="flex flex-wrap items-center gap-x-2">
            <button type="button" role="checkbox" aria-checked={agree} onClick={() => { setAgree(!agree); setNudge(null); }} className="flex min-h-11 min-w-0 items-center gap-3 text-left">
              <span key={nudge ?? 0} className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border-2", agree ? "border-slate-800 bg-slate-800 text-white" : nudge !== null ? "zz-pop border-slate-800" : "border-slate-300")}>
                {agree && <Check className="size-4" strokeWidth={3} aria-hidden />}
              </span>
              <span className="text-body-1 font-semibold break-keep text-slate-900">[필수] 개인정보 제3자 제공 동의</span>
            </button>
            <button type="button" aria-expanded={open} aria-controls="zz-consent" onClick={() => setOpen(!open)} className="ml-auto flex h-11 shrink-0 items-center gap-0.5 text-body-2 font-medium text-slate-600">
              내용 보기
              <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
            </button>
          </div>
          <div id="zz-consent" className={cn("grid transition-[grid-template-rows] duration-300 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <div className="overflow-hidden" inert={!open}>
              <dl className="mt-1 space-y-1 rounded-xl bg-baro-field px-4 py-3 text-body-3">
                {[
                  ["받는 곳", place.org],
                  ["목적", "포인트 사용 상담"],
                  ["항목", "이름 · 휴대폰 번호"],
                  ["보관", "상담 후 바로 삭제"],
                ].map(([k, v]) => (
                  <div key={k} className="flex gap-3">
                    <dt className="w-14 shrink-0 text-slate-600">{k}</dt>
                    <dd className="min-w-0 font-medium break-keep text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 mb-2 text-body-3 break-keep text-slate-600">동의하지 않으셔도 괜찮지만, 이 경우 <span className="whitespace-nowrap">상담 신청은 어려워요.</span></p>
            </div>
          </div>
        </section>
      </div>
      {bar(
        `${n(amount)}P 쓰고 상담 신청하기`,
        () => {
          const now = new Date();
          const c: PointRequest = { id: `k${now.getTime()}`, place: place.id, amount, date: ymd(now) };
          write(REQUEST_KEY, JSON.stringify([c, ...JSON.parse(read(REQUEST_KEY) ?? EMPTY)]));
          setGot(c);
          window.scrollTo({ top: 0 });
        },
        !agree,
        remind,
      )}
    </div>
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
      <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] text-slate-900">
        {/* 좁으면 "상담 / 연락"이 아니라 마침표 뒤에서 넘어가게 */}
        신청했어요. <span className="whitespace-nowrap">상담 연락 드릴게요</span>
      </h1>
      <p className="mt-3 text-body-1 break-keep text-slate-700">교육포인트 {n(request.amount)}P를 {place.label}에 쓰기로 했어요.</p>
      {MUST_TALK[place.id] && <p className="mt-4 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold break-keep text-slate-800">{MUST_TALK[place.id].short}.</p>}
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
