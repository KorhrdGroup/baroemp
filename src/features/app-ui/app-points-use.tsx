"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronLeft, Search, X } from "lucide-react";
import { requestPointUseAction } from "@/features/points/point-use-actions";
import {
  consentRows,
  defaultAmount,
  MUST_TALK,
  pointsToNextUnit,
  pointUseErrorMessage,
  usableAmount,
  USE_ABOUT,
  USE_PLACES,
  USE_UNIT,
  findUsePlace,
  type PointUseErrorCode,
  type UsePlaceId,
} from "@/lib/points/use-places";
import { CERT_GROUPS, MAX_CERT_PICK, searchCerts } from "@/lib/points/cert-list";
import { cn } from "@/lib/utils";
import { AppArt } from "./app-art";
import { MyCoin } from "./app-my-parts";
import { AppPointRequestCard, UseAmountTags } from "./app-point-use-parts";

/*
  앱 교육포인트 쓰기(확정안 draft/app-home points-use.tsx, 12/9 1단계). (site)/mypage/points/use/page.tsx 가 앱 요청일 때만 그린다.
  쓰는 곳 고르기 → 얼마나 쓸지(쓰는 곳마다 정해진 금액) → 상담이 꼭 필요한 이유 → 제3자 제공 동의(체크 전엔 신청 단추가 꺼진 채 누르면 알림)
  → 신청 → 다 쓴 화면. ?start=cert|credit(시안 ?place= 도)이면 그 곳을 고른 채 시작(학점은행제는 금액, 자격증은 자격증 고르기부터).
  자격증 발급비는 쓰는 곳 다음에 "어느 자격증?"(한직훈 자격증 82개, cert-list.ts)을 최대 10개 고른다(12/10 사용자) — 고른 자격증이 모두
  오피스 학점연계 신청 1건에 들어간다. 포인트는 자격증 수와 상관없이 고른 금액 한 번만 쓴다.
  시안과 다른 것:
  - sessionStorage 대신 서버 액션(requestPointUseAction) → DB 함수가 포인트를 잠그고 관리자 상담 신청에 넣는다(DB 0115).
  - 잔액은 운영 값. 쓸 수 없는 곳은 고를 수 없게: 학점은행제 스위치(POINT_USE_CREDIT_OFF)면 목록에서 숨긴다(아래 blockedReason 은 숨김 판정에도 쓴다). 같은 곳에 처리 전 신청이 있어도
    또 신청할 수 있다(12/10 사용자, DB 0124) — "신청 중 N건 · 또 신청할 수 있어요"로 알려만 준다.
  - 가진 포인트보다 큰 금액이면 신청 단추를 끈다(시안은 1만P 미만에서도 눌렸다). 실패하면 코드별 한국어 문구를 단추 위에 띄운다.
  - 큰 글씨: 시안 data-zz-big → data-ah-big, 여백은 ah-tight. 다 쓴 화면의 바뀜 움직임(zz-swap)은 운영에 없어 뺐다.
*/

const n = (v: number) => v.toLocaleString("ko-KR");

type Done = { place: UsePlaceId; amount: number; createdAt: string; certNames: string[] };

export function AppPointsUse({
  balance,
  start,
  creditOff,
  openCounts,
}: {
  balance: number;
  /** 고른 채로 열 곳(쓸 수 있을 때만 page 가 넘긴다) */
  start?: UsePlaceId;
  /** 학점은행제 쓰기를 닫았는지(POINT_USE_CREDIT_OFF) */
  creditOff: boolean;
  /** 쓰는 곳마다 처리 전 신청 수(안내만, 막지 않는다) */
  openCounts: Partial<Record<UsePlaceId, number>>;
}) {
  const router = useRouter();
  const usable = usableAmount(balance);
  const blockedReason = (id: UsePlaceId): string | null =>
    id === "credit" && creditOff ? "준비 중이에요" : null;
  const startOk = start && usable > 0 && !blockedReason(start) ? start : undefined;

  const [pick, setPick] = useState<UsePlaceId | null>(startOk ?? null);
  // 자격증 발급비는 금액 전에 자격증을 고른다
  const [step, setStep] = useState<"place" | "cert" | "amount">(startOk === "cert" ? "cert" : startOk ? "amount" : "place");
  /** 고른 자격증(고른 순서, 최대 MAX_CERT_PICK 개) */
  const [certNames, setCertNames] = useState<string[]>([]);
  /** 쓰는 곳 고르기를 한 번이라도 거쳤는지 — 금액 화면 "뒤로"를 쓰는 곳 고르기로 보낼지(거쳤음), 앞 화면으로 나갈지(?start 로 바로 옴) */
  const [sawPlace, setSawPlace] = useState(!startOk);
  const [certQuery, setCertQuery] = useState("");
  const [certGroup, setCertGroup] = useState<string | null>(null);
  const [amount, setAmount] = useState(startOk ? defaultAmount(startOk, balance) : USE_UNIT);
  const [agree, setAgree] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<PointUseErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  /** 동의 전에 신청 단추를 누른 횟수(말풍선 · 체크 상자 톡을 다시 틀려고 key 로 쓴다). 1.8초(.ah-bubble 길이) 뒤 지운다.
      움직임 줄이기 설정에선 .ah-bubble 이 멈춰 animationend 가 오지 않아 타이머로 지운다 */
  const [nudge, setNudge] = useState<number | null>(null);
  useEffect(() => {
    if (nudge === null) return;
    const t = setTimeout(() => setNudge(null), 1800);
    return () => clearTimeout(t);
  }, [nudge]);
  /** 10개를 넘겨 누른 횟수(말풍선 key) — 위 nudge 와 같은 방식으로 1.8초 뒤 지운다 */
  const [certFull, setCertFull] = useState<number | null>(null);
  useEffect(() => {
    if (certFull === null) return;
    const t = setTimeout(() => setCertFull(null), 1800);
    return () => clearTimeout(t);
  }, [certFull]);
  const remind = () => {
    setNudge((v) => (v ?? 0) + 1);
    document.getElementById("ah-consent-box")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const [done, setDone] = useState<Done | null>(null);

  if (done) return <UseDone request={done} />;

  const place = pick ? findUsePlace(pick) : undefined;
  const goBack = () => {
    // 금액 → (자격증이면) 자격증 고르기 → 쓰는 곳 고르기. 자격증 고르기의 "뒤로"는 늘 쓰는 곳 고르기로(?start=cert 로 들어와도
    // 학점은행제로 바꿀 수 있게 — 쓰는 곳 고르기에서 한 번 더 "뒤로"면 앞 화면). 학점은행제 금액은 쓰는 곳 고르기를 거쳤으면 그리로,
    // ?start=credit 로 바로 들어왔으면 앞 화면으로
    if (step === "amount" && pick === "cert") {
      setStep("cert");
      setError(null);
      return;
    }
    if (step === "cert" || (step === "amount" && sawPlace)) {
      setCertFull(null);
      setSawPlace(true);
      setStep("place");
      setError(null);
      return;
    }
    if (window.history.length > 1) router.back();
    else router.push("/mypage/points");
  };
  // AppScreenHeader 와 같은 머리(위로 밀어도 남음). 금액 단계에서 고르기로 왔으면 "뒤로"는 고르기로
  const header = (
    <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center">
        <button type="button" onClick={goBack} aria-label="뒤로" className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
          <ChevronLeft className="size-6" aria-hidden />
          뒤로
        </button>
      </div>
    </header>
  );
  // blocked = 꺼져 있어도 누를 수 있게 두고(aria-disabled) 누르면 부른다. 동의 전 신청 단추가 "왜 안 눌리지?"가 되지 않게(시안 12/8)
  const bar = (label: string, onClick: () => void, disabled = false, blocked?: () => void) => (
    <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {(nudge !== null || certFull !== null) && (
        <span
          key={certFull !== null ? `c${certFull}` : nudge}
          role="status"
          className="ah-bubble absolute bottom-full left-1/2 mb-1 origin-bottom -translate-x-1/2 rounded-full bg-slate-800 px-4 py-2 text-body-2 font-semibold whitespace-nowrap text-white shadow-md"
        >
          {certFull !== null ? `최대 ${MAX_CERT_PICK}개까지 고를 수 있어요` : "개인정보 제공에 동의해 주세요"}
          <span className="absolute top-full left-1/2 -mt-[3px] size-2 -translate-x-1/2 rotate-45 bg-slate-800" />
        </span>
      )}
      {error && (
        <p role="alert" className="mb-2 rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold break-keep text-rose-700">
          {pointUseErrorMessage(error)}
          {error === "not_verified" && (
            <Link href="/mypage/points" className="ml-1 underline underline-offset-2">
              인증하러 가기
            </Link>
          )}
          {error === "unconfirmed" && (
            <Link href="/mypage/points" className="ml-1 underline underline-offset-2">
              신청 내역 보기
            </Link>
          )}
        </p>
      )}
      <button
        type="button"
        disabled={(disabled && !blocked) || pending}
        aria-disabled={disabled || undefined}
        onClick={disabled ? blocked : onClick}
        className={cn("h-14 w-full rounded-xl text-body-1 font-semibold", disabled || pending ? "bg-slate-200 text-slate-500" : "bg-baro-blue text-white")}
      >
        {pending ? "신청하는 중…" : label}
      </button>
    </div>
  );

  if (step === "place" || !place)
    return (
      <div className="ah-tight mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
        {header}
        <div className="flex-1 space-y-4 px-5 pb-6">
          <h1 className="px-1 pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">교육포인트를 어디에 쓸까요?</h1>
          <section className="rounded-card bg-white p-5">
            <p className="flex items-baseline justify-between">
              <span className="text-body-1 text-slate-700">내 교육포인트</span>
              <span className="flex items-center gap-1.5 text-title-2 font-bold text-slate-900">
                <MyCoin className="size-6" />
                {n(balance)}P
              </span>
            </p>
            <p className="mt-1 flex items-baseline justify-between text-body-2 text-slate-700">
              {usable ? (
                <>
                  지금 쓸 수 있는 교육포인트
                  <span className="font-semibold text-slate-900">{n(usable)}P</span>
                </>
              ) : (
                `${n(pointsToNextUnit(balance))}P 더 모으면 쓸 수 있어요`
              )}
            </p>
            <p className="mt-3 rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-700">1만P부터 쓸 수 있어요. 1P는 1원이에요.</p>
          </section>
          <div role="radiogroup" aria-label="쓰는 곳" className="space-y-3">
            {/* 닫은 곳(학점은행제 스위치)은 줄째 숨긴다 — "준비 중" 표시는 애플 심사 2.1(미완성 기능)에 걸린다 */}
            {USE_PLACES.filter((p) => !blockedReason(p.id)).map((p) => {
              const on = pick === p.id;
              const why = blockedReason(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!usable || Boolean(why)}
                  onClick={() => {
                    setPick(p.id);
                    setAmount(defaultAmount(p.id, balance));
                    setAgree(false);
                    setError(null);
                    if (p.id !== "cert") setCertNames([]);
                  }}
                  className={cn(
                    "flex w-full items-center gap-4 rounded-card border-2 bg-white p-5 text-left [html[data-ah-big]_&]:flex-wrap [html[data-ah-big]_&]:gap-y-2",
                    on ? "border-slate-800" : "border-transparent",
                  )}
                >
                  {/* 큰 글씨(시안 12/8): 금액 화면 카드처럼 그림과 고름 동그라미를 윗줄 양끝에, 글자는 아랫줄 전체 폭으로 */}
                  <AppArt name={p.art} className={cn("size-12 shrink-0", why && "opacity-50")} />
                  <span className="min-w-0 flex-1 [html[data-ah-big]_&]:order-last [html[data-ah-big]_&]:basis-full">
                    <span className="block text-body-1 font-semibold break-keep text-slate-900">{p.label}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
                      {p.org} · {USE_ABOUT[p.id]}
                    </span>
                    <UseAmountTags amounts={p.amounts} className="mt-2" />
                    {why ? (
                      <span className="mt-2 block text-body-3 font-semibold break-keep text-slate-700">{why}</span>
                    ) : (
                      <span className="mt-2 block text-body-3 font-semibold break-keep text-slate-700">{MUST_TALK[p.id].short}</span>
                    )}
                    {!why && (openCounts[p.id] ?? 0) > 0 && (
                      <span className="mt-1 block text-body-3 font-semibold break-keep text-baro-blue">
                        신청 중 {openCounts[p.id]}건 · 또 신청할 수 있어요
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border-2 [html[data-ah-big]_&]:ml-auto",
                      on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300",
                    )}
                  >
                    {on && <Check className="size-4" strokeWidth={3} aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {bar("다음", () => setStep(pick === "cert" ? "cert" : "amount"), !pick || !usable || Boolean(pick && blockedReason(pick)))}
      </div>
    );

  // 자격증 발급비: 어느 자격증에 쓸지(찾기 · 분류 칩 · 목록). 고른 자격증이 오피스 학점연계 신청의 「신청 자격증」이 된다
  if (step === "cert" || (place.id === "cert" && certNames.length === 0)) {
    const found = searchCerts(certQuery);
    const shown = certGroup && !certQuery.trim() ? found.filter((g) => g.label === certGroup) : found;
    return (
      <div className="ah-tight mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
        {header}
        <div className="flex-1 space-y-4 px-5 pb-6">
          <h1 className="px-1 pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">어느 자격증에 쓸까요?</h1>
          <p className="-mt-2 px-1 text-body-2 break-keep text-slate-600">한평생직업훈련 자격증 중에서 최대 {MAX_CERT_PICK}개까지 골라 주세요. 상담 때 바꿀 수도 있어요.</p>
          <label className="flex h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 focus-within:border-slate-800">
            <Search className="size-5 shrink-0 text-slate-500" aria-hidden />
            <input
              type="search"
              value={certQuery}
              onChange={(e) => setCertQuery(e.target.value)}
              placeholder="자격증 이름 찾기 (예: 심리상담)"
              aria-label="자격증 이름 찾기"
              className="h-full min-w-0 flex-1 bg-transparent text-body-1 text-slate-900 outline-none placeholder:text-slate-400"
            />
          </label>
          {certNames.length > 0 && (
            <div role="group" aria-label="고른 자격증" className="flex flex-wrap gap-2">
              {certNames.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCertNames((v) => v.filter((x) => x !== c))}
                  aria-label={`${c} 빼기`}
                  className="flex h-9 items-center gap-1 rounded-full bg-slate-800 pr-2.5 pl-3.5 text-body-2 font-semibold text-white"
                >
                  {c}
                  <X className="size-4" strokeWidth={2.5} aria-hidden />
                </button>
              ))}
            </div>
          )}
          {!certQuery.trim() && (
            <div role="group" aria-label="분류" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
              {[null, ...CERT_GROUPS.map((g) => g.label)].map((label) => {
                const on = certGroup === label;
                return (
                  <button
                    key={label ?? "all"}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCertGroup(label)}
                    className={cn(
                      "h-10 shrink-0 rounded-full border px-4 text-body-2 font-semibold whitespace-nowrap",
                      on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white text-slate-700",
                    )}
                  >
                    {label ?? "전체"}
                  </button>
                );
              })}
            </div>
          )}
          {shown.length === 0 ? (
            <p className="rounded-card bg-white p-5 text-body-1 break-keep text-slate-700">찾는 자격증이 없어요. 다른 이름으로 찾아보세요.</p>
          ) : (
            <div role="group" aria-label={`자격증 (최대 ${MAX_CERT_PICK}개)`} className="space-y-4">
              {shown.map((g) => (
                <section key={g.label} className="overflow-hidden rounded-card bg-white">
                  <h2 className="px-5 pt-4 pb-1 text-body-2 font-semibold text-slate-600">{g.label}</h2>
                  {g.certs.map((c) => {
                    const on = certNames.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => {
                          setError(null);
                          if (on) setCertNames((v) => v.filter((x) => x !== c));
                          else if (certNames.length >= MAX_CERT_PICK) setCertFull((v) => (v ?? 0) + 1);
                          else setCertNames((v) => [...v, c]);
                        }}
                        className="flex min-h-14 w-full items-center gap-3 px-5 py-3 text-left"
                      >
                        <span className={cn("min-w-0 flex-1 text-body-1 break-keep", on ? "font-semibold text-slate-900" : "text-slate-800")}>{c}</span>
                        <span
                          className={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded-md border-2",
                            on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300",
                          )}
                        >
                          {on && <Check className="size-4" strokeWidth={3} aria-hidden />}
                        </span>
                      </button>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </div>
        {bar(certNames.length ? `${certNames.length}개 고르기` : "자격증을 골라 주세요", () => {
          setCertFull(null);
          setStep("amount");
        }, certNames.length === 0)}
      </div>
    );
  }

  // 쓰는 곳마다 정해진 금액(시안 12/7). 가진 포인트보다 큰 금액은 보여 주되 누를 수 없다
  const options = place.amounts.map((v) => v * USE_UNIT);
  const short = amount > balance;
  const submit = () => {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await requestPointUseAction({ place: place.id, amount, consent: agree, certNames: place.id === "cert" ? certNames : undefined });
        if (!res.ok) {
          setError(res.code);
          // 잔액 · 신청 중 여부가 바뀌었을 수 있다 → 화면 값을 새로 받는다
          if (res.code === "insufficient" || res.code === "already_requested") router.refresh();
          // 자격증을 다시 고르게
          if (res.code === "cert_required") setStep("cert");
          return;
        }
        setDone({ place: place.id, amount, createdAt: new Date().toISOString(), certNames: place.id === "cert" ? certNames : [] });
        window.scrollTo({ top: 0 });
        router.refresh();
      } catch {
        // 응답만 못 받았을 수 있다(서버에선 신청이 끝났을 수도). 신청 중이어도 또 신청할 수 있게 바뀌어(DB 0124) 다시 누르면
        // 30초가 지난 뒤엔 두 번 들어간다 → 화면 값을 새로 받고(신청 중 N건) 내역부터 보라고 알린다
        setError("unconfirmed");
        router.refresh();
      }
    });
  };
  return (
    <div className="ah-tight mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
      {header}
      <div className="flex-1 space-y-4 px-5 pb-6">
        <h1 className="px-1 pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">얼마나 쓸까요?</h1>
        <section className="rounded-card bg-white p-5">
          {/* 큰 글씨(시안 12/8): 그림 · 글자 · 바꾸기가 한 줄이면 "한평생원격교/육원"처럼 끊기니, 그림과 바꾸기를 윗줄 양끝에 두고 글자는 아랫줄 전체 폭으로 */}
          <div className="flex items-center gap-4 [html[data-ah-big]_&]:flex-wrap [html[data-ah-big]_&]:gap-y-2">
            <AppArt name={place.art} className="size-12 shrink-0" />
            <span className="min-w-0 flex-1 [html[data-ah-big]_&]:order-last [html[data-ah-big]_&]:basis-full">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{place.label}</span>
              {place.id === "cert" && certNames.length > 0 && (
                <span className="mt-0.5 block text-body-1 font-semibold break-keep text-baro-blue">{certNames.join(", ")}</span>
              )}
              <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{place.org}에서 써요</span>
            </span>
            <button
              type="button"
              onClick={() => {
                // 자격증은 자격증 고르기로(거기서 "뒤로"면 쓰는 곳 고르기)
                if (place.id !== "cert") setSawPlace(true);
                setStep(place.id === "cert" ? "cert" : "place");
                setError(null);
              }}
              className="h-11 shrink-0 px-2 text-body-2 font-medium text-slate-700 [html[data-ah-big]_&]:ml-auto"
            >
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
              const over = v > balance;
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={over}
                  onClick={() => {
                    setAmount(v);
                    setError(null);
                  }}
                  className={cn(
                    "h-14 rounded-xl border text-body-1",
                    on ? "border-slate-800 font-semibold text-slate-900" : over ? "border-slate-200 bg-slate-50 font-medium text-slate-400" : "border-slate-300 font-medium text-slate-800",
                  )}
                >
                  {n(v / USE_UNIT)}만P
                </button>
              );
            })}
          </div>
          {/* 시안 12/8 "간결하게": 요약 두 줄은 짧은 이름으로 */}
          <dl className="mt-5 space-y-2 rounded-xl bg-baro-field px-4 py-4 text-body-2">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">할인</dt>
              <dd className="font-semibold text-slate-900">{n(amount)}원</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">남는 포인트</dt>
              <dd className="font-semibold text-slate-900">{n(Math.max(0, balance - amount))}P</dd>
            </div>
          </dl>
        </section>

        {/* 제3자 제공 동의(시안 12/8): 체크해야 아래 신청 단추가 켜진다. 내용은 "내용 보기"를 눌러야 펼친다. 높이는 grid-rows 0fr → 1fr 로 부드럽게 */}
        <section id="ah-consent-box" className="rounded-card bg-white px-5 pt-5 pb-3">
          {/* 상담 안내와 동의를 한 칸에(12/10): 왜 연락이 가는지 읽고 바로 아래에서 동의한다 */}
          <p className="border-b border-border pb-4 text-body-2 font-medium break-keep text-slate-800">{MUST_TALK[place.id].full}</p>
          <div aria-hidden className="h-2" />
          {/* "내용 보기"는 동의 줄 오른쪽 끝에. 한 줄에 다 안 들어가는 좁은 화면에선 문구를 꺾지 않고 "내용 보기"만 아랫줄 오른쪽으로 */}
          <div className="flex flex-wrap items-center gap-x-2">
            <button
              type="button"
              role="checkbox"
              aria-checked={agree}
              onClick={() => {
                setAgree(!agree);
                setNudge(null);
                if (error === "consent_required") setError(null);
              }}
              className="flex min-h-11 min-w-0 items-center gap-3 text-left"
            >
              <span
                key={nudge ?? 0}
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-md border-2",
                  agree ? "border-slate-800 bg-slate-800 text-white" : nudge !== null ? "ah-pop border-slate-800" : "border-slate-300",
                )}
              >
                {agree && <Check className="size-4" strokeWidth={3} aria-hidden />}
              </span>
              <span className="text-body-1 font-semibold break-keep text-slate-900">[필수] 개인정보 제3자 제공 동의</span>
            </button>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="ah-consent"
              onClick={() => setOpen(!open)}
              className="ml-auto flex h-11 shrink-0 items-center gap-0.5 text-body-2 font-medium text-slate-600"
            >
              내용 보기
              <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
            </button>
          </div>
          <div id="ah-consent" className={cn("grid transition-[grid-template-rows] duration-300 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <div className="overflow-hidden" inert={!open}>
              <dl className="mt-1 space-y-1 rounded-xl bg-baro-field px-4 py-3 text-body-3">
                {consentRows(place.id).map(([k, v]) => (
                  <div key={k} className="flex gap-3">
                    <dt className="w-14 shrink-0 text-slate-600">{k}</dt>
                    <dd className="min-w-0 font-medium break-keep text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 mb-2 text-body-3 break-keep text-slate-600">
                동의하지 않으셔도 괜찮지만, 이 경우 <span className="whitespace-nowrap">상담 신청은 어려워요.</span>
              </p>
            </div>
          </div>
        </section>
      </div>
      {short
        ? bar(`${n(amount)}P 쓰고 상담 신청하기`, submit, true)
        : bar(`${n(amount)}P 쓰고 상담 신청하기`, submit, !agree, remind)}
    </div>
  );
}

/** 다 쓴 화면(시안 Done): 상담 연락 안내 · 신청 카드 · 진행 순서 · 교육포인트 보기 · 홈으로 */
function UseDone({ request }: { request: Done }) {
  const place = findUsePlace(request.place);
  if (!place) return null;
  /* 12/10 문구(요청 그대로): 제목 아래 회색 상자에 자격증 · 학위의 효력 안내, 진행 순서 세 줄(쓰는 곳마다 다르다).
     포인트 화면에서는 "상담사" 대신 "담당자"라고 쓴다 */
  const cert = place.id === "cert";
  const note = cert
    ? "추후 발급 받게 될 자격증은 한국직업능력연구원 정식 등록 자격증으로 이력서 기재가 가능합니다."
    : "학점은행제도를 통한 학위는 교육부 장관 명의로 발급되며, 대학교 학위와 동등한 효력을 갖습니다.";
  // 아이폰은 "10,000원"을 쉼표 뒤에서 끊어 줄을 바꾼다(12/14) → 금액은 한 덩어리로
  const won = <span className="whitespace-nowrap">{n(request.amount)}원이</span>;
  const how = cert
    ? ["포인트 인증한 휴대폰 번호로 담당자가 연락 드려요", "취업 희망 분야와 자격증 종류를 결정해요", <>수강 후 발급비에서 {won} 할인돼요</>]
    : ["포인트 인증한 휴대폰 번호로 담당자가 연락 드려요", "최종학력 및 취업분야에 맞춰 과정을 안내 받아요", <>과정 수강료에서 {won} 할인돼요</>];
  return (
    <div className="ah-tight mx-auto flex min-h-dvh max-w-xl flex-col bg-white px-5 pt-10">
      <AppArt name="headset" priority className="ah-grow size-24" />
      <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] text-slate-900">
        {place.label}
        <br />
        할인을 신청했어요
      </h1>
      <p className="mt-4 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold break-keep text-slate-800">{note}</p>
      <AppPointRequestCard request={{ ...request, status: "requested" }} className="mt-5" />
      <h2 className="mt-6 text-body-1 font-semibold text-slate-900">이렇게 진행돼요</h2>
      <ol className="mt-3 space-y-2.5">
        {how.map((h, i) => (
          <li key={i} className="flex items-start gap-3 text-body-1 break-keep text-slate-800">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-2 font-semibold text-slate-700">{i + 1}</span>
            <span className="pt-0.5">{h}</span>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-body-2 break-keep text-slate-600">신청한 내역은 마이 › 교육포인트에서 다시 볼 수 있어요.</p>
      <div className="sticky bottom-0 mt-auto space-y-2 bg-white pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <Link href="/mypage/points" replace className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          교육포인트 보기
        </Link>
        <Link href="/" className="flex h-14 items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
          홈으로
        </Link>
      </div>
    </div>
  );
}
