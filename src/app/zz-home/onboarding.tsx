"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, LocateFixed } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORIES, categoryLabel, LICENSE_OF, recommend } from "./categories";
import { CITY, DISTRICTS, type Row, WISH } from "./data";
import { HOURS } from "./lists";
import { SCALE_KEY, useTextScale } from "./my";
import { Art } from "./duck";
import { CategoryIcon } from "./parts";
import { read, subscribe, write } from "./toast";

/*
  확정안 첫 설정(12/7): 희망 지역 · 직종 고르기. 웹사이트 온보딩(features/onboarding/onboarding-wizard)의 여덟 단계 중
  맞춤 공고에 바로 쓰이는 셋(지역 · 직종 · 일하는 시간)만 앱에 둔다. 나머지(취업상태 · 월급 · 시기 · 훈련 · 자격증)는 가입 뒤에.
  - 로그인 전(첫 실행): 글자 크기 → 지역 → 직종 → 시간 → "공고 N건 찾았어요" → 그 조건으로 연 일자리 목록
  - 마이 "바꾸기"(from=my): 글자 크기는 건너뛰고, 마치면 마이로
  고른 값은 sessionStorage(zz-wish)에 두어 마이의 희망 조건 줄이 읽는다. 직종 · 시간은 하나만 고른다(목록 거르기가 하나씩이라)
*/
export type Wish = { d: string; c: string; h: string };
const WISH_KEY = "zz-wish";
const DEFAULT_WISH: Wish = { d: WISH.district, c: WISH.category, h: "all" };

/** 첫 설정에서 고른 희망 조건. 아직 안 골랐으면 null. */
export function useStoredWish(): Wish | null {
  const raw = useSyncExternalStore(subscribe, () => read(WISH_KEY), () => null);
  return useMemo(() => (raw ? (JSON.parse(raw) as Wish) : null), [raw]);
}
/** 저장된 희망 조건(없으면 시안 회원 김영희의 값). */
export function useWish(): Wish {
  return useStoredWish() ?? DEFAULT_WISH;
}
/** 희망 조건에 맞는 공고(권하는 차례). 시간에 맞는 게 없으면 시간은 빼고 센다. loose = 시간을 뺐는지 */
export function wishJobs(jobs: Row[], w: Partial<Wish>): { rows: Row[]; loose: boolean } {
  const base = jobs.filter((j) => j.district === w.d && (!w.c || w.c === "all" || j.category === w.c));
  const timed = !w.h || w.h === "all" ? base : base.filter((j) => j.band === w.h);
  return timed.length || !base.length ? { rows: recommend(timed), loose: false } : { rows: recommend(base), loose: true };
}
export const jobName = (c: string) => LICENSE_OF[c] ?? categoryLabel(c);
const hoursName = (h: string) => HOURS.find((x) => x.id === h)?.label.split(" (")[0] ?? "";
/** "수원시 영통구 · 요양보호사 · 오전만" */
export const wishText = (w: Wish) => [`${CITY} ${w.d}`, w.c !== "all" ? jobName(w.c) : "모든 일", w.h !== "all" ? hoursName(w.h) : ""].filter(Boolean).join(" · ");

const JOBS = CATEGORIES.filter((c) => c.id !== "all");
// 맨 위에서 HOURS 를 바로 읽지 않는다: lists → assessment → onboarding → lists 로 돌아 와 HOURS 가 아직 비어 있을 때가 있다(12/8 일자리 진단 카드)
const times = () => HOURS.filter((h) => h.id !== "short");

type Step = "text" | "place" | "job" | "time" | "done";

export function Onboarding({ jobs, fromMy }: { jobs: Row[]; fromMy: boolean }) {
  const router = useRouter();
  const saved = useWish();
  const steps: Step[] = fromMy ? ["place", "job", "time"] : ["text", "place", "job", "time", "done"];
  const [i, setI] = useState(0);
  // 처음 온 사람은 빈 칸에서, 마이에서 온 회원은 지금 값에서 시작
  const [w, setW] = useState<Partial<Wish>>(fromMy ? saved : { h: "all" });
  const [located, setLocated] = useState(false);
  const scale = useTextScale();
  const step = steps[i];
  const asked = steps.filter((s) => s !== "done");
  const exit = fromMy ? "/zz-home/final/my" : "/zz-home/final?who=new";

  const count = (x: Partial<Wish>) =>
    jobs.filter((j) => j.district === x.d && (x.c === "all" || j.category === x.c) && (!x.h || x.h === "all" || j.band === x.h)).length;
  const ready = step === "place" ? Boolean(w.d) : step === "job" ? Boolean(w.c) : true;
  const next = () => {
    if (step === "time") {
      write(WISH_KEY, JSON.stringify({ d: w.d, c: w.c, h: w.h ?? "all" }));
      if (fromMy) return router.push("/zz-home/final/my");
    }
    setI((x) => x + 1);
  };

  if (step === "done") {
    const n = count(w);
    const loose = n === 0 ? count({ ...w, h: "all" }) : n;
    const params = new URLSearchParams({ who: "new", d: w.d ?? "all", c: w.c ?? "all", s: "rec", ...(n && w.h !== "all" ? { h: w.h ?? "all" } : {}) });
    return (
      <div className="zz-swap mx-auto flex min-h-dvh max-w-xl flex-col bg-white px-5 pt-[calc(4rem+env(safe-area-inset-top))]">
        <Art name="popper" priority className="size-24" />
        <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">
          {w.d} {jobName(w.c ?? "all")} 공고
          <br />
          {loose}건을 찾았어요
        </h1>
        <p className="mt-3 text-body-1 break-keep text-slate-700">
          {n === 0 && w.h !== "all" ? `${hoursName(w.h ?? "")} 공고는 지금 없어서, 시간과 상관없이 모았어요. ` : ""}
          가입하면 이 조건에 맞는 새 공고를 카카오톡으로 알려 드려요.
        </p>
        <p className="mt-6 rounded-xl bg-baro-field px-4 py-3.5 text-body-2 font-semibold break-keep text-slate-900">{wishText({ d: w.d ?? "", c: w.c ?? "all", h: w.h ?? "all" })}</p>
        {/* 글자 크게(zoom)면 min-h-dvh 가 화면보다 길어져 mt-auto 단추가 밀려나, 아래에 붙여 둔다 */}
        <div className="sticky bottom-0 mt-auto space-y-2 bg-white pt-8 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <Link href={`/zz-home/final/jobs?${params}`} className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            공고 보러 가기
          </Link>
          <Link href="/signup" className="flex h-14 items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
            회원가입하고 알림 받기
          </Link>
        </div>
      </div>
    );
  }

  const choice = (on: boolean) => cn("flex items-center gap-3 rounded-xl border-2 px-4 text-left text-body-1", on ? "border-baro-blue bg-blue-50 font-semibold text-baro-blue" : "border-transparent bg-baro-field font-medium text-slate-800");

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white zz-tight">
      <header className="sticky top-0 z-30 bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-2">
          {i > 0 ? (
            <button type="button" onClick={() => setI((x) => x - 1)} className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
              <ChevronLeft className="size-6" aria-hidden />
              이전
            </button>
          ) : (
            <Link href={exit} className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
              <ChevronLeft className="size-6" aria-hidden />
              {fromMy ? "마이" : "홈"}
            </Link>
          )}
          {!fromMy && (
            <Link href={exit} className="flex h-12 items-center px-3 text-body-2 font-medium text-slate-600">
              나중에 하기
            </Link>
          )}
        </div>
        <div className="flex gap-1 px-5">
          {asked.map((s, k) => (
            <span key={s} className={cn("h-1.5 flex-1 rounded-full transition-colors", k <= i ? "bg-baro-blue" : "bg-slate-200")} />
          ))}
        </div>
      </header>

      <div key={step} className="zz-swap flex-1 px-5 pt-7 pb-6 [html[data-zz-big]_&]:pt-5">
        {step === "text" && (
          <>
            <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">글자 크기를 골라 주세요</h1>
            <p className="mt-2 text-body-1 break-keep text-slate-700">편하게 읽히는 쪽을 눌러 보세요. 마이에서 언제든 바꿀 수 있어요.</p>
            <div role="radiogroup" aria-label="글자 크기" className="mt-6 space-y-3">
              {[
                { value: "1", label: "보통", sample: "text-body-1" },
                { value: "1.2", label: "크게", sample: "text-title-2" },
              ].map((x) => {
                const on = scale === x.value;
                return (
                  <button key={x.value} type="button" role="radio" aria-checked={on} onClick={() => write(SCALE_KEY, x.value)} className={cn(choice(on), "w-full flex-col items-start gap-1 py-5")}>
                    <span className="flex w-full items-center justify-between text-body-2 font-semibold text-slate-700">
                      {x.label}
                      {on && <Check className="size-5 text-baro-blue" strokeWidth={2.6} aria-hidden />}
                    </span>
                    <span className={cn(x.sample, "font-semibold text-slate-900")}>집 근처 요양보호사 공고</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === "place" && (
          <>
            <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">어디서 일하고 싶으세요?</h1>
            <p className="mt-2 text-body-1 break-keep text-slate-700">고른 동네 공고를 먼저 보여 드려요.</p>
            <button
              type="button"
              onClick={() => {
                setLocated(true);
                setW({ ...w, d: DISTRICTS[0] });
              }}
              className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 text-body-1 font-semibold text-slate-900"
            >
              <LocateFixed className="size-5" aria-hidden />
              {located ? `지금 위치: ${CITY} ${DISTRICTS[0]}` : "지금 위치로 찾기"}
            </button>
            <p className="mt-6 text-body-2 font-semibold text-slate-700">경기 {CITY}</p>
            <div role="radiogroup" aria-label="동네" className="mt-2 grid grid-cols-2 gap-2">
              {DISTRICTS.map((d) => (
                <button key={d} type="button" role="radio" aria-checked={w.d === d} onClick={() => setW({ ...w, d })} className={cn(choice(w.d === d), "h-16 justify-between")}>
                  {d}
                  {w.d === d && <Check className="size-5" strokeWidth={2.6} aria-hidden />}
                </button>
              ))}
            </div>
            <p className="mt-3 text-body-3 text-slate-500">시안이라 수원시 네 구만 있어요.</p>
          </>
        )}

        {step === "job" && (
          <>
            <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">어떤 일을 찾으세요?</h1>
            <p className="mt-2 text-body-1 break-keep text-slate-700">가장 하고 싶은 일 하나를 골라 주세요. 나중에 바꿀 수 있어요.</p>
            <div role="radiogroup" aria-label="직종" className="mt-6 grid grid-cols-2 gap-2">
              {JOBS.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={w.c === c.id} onClick={() => setW({ ...w, c: c.id })} className={cn(choice(w.c === c.id), "min-h-24 flex-col justify-center gap-1.5 py-3 text-center")}>
                  <CategoryIcon id={c.id} className="size-8 shrink-0" />
                  <span className="break-keep">{jobName(c.id)}</span>
                </button>
              ))}
              <button type="button" role="radio" aria-checked={w.c === "all"} onClick={() => setW({ ...w, c: "all" })} className={cn(choice(w.c === "all"), "col-span-2 h-16 justify-center")}>
                아직 모르겠어요 · 모두 볼게요
              </button>
            </div>
          </>
        )}

        {step === "time" && (
          <>
            <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">언제 일하고 싶으세요?</h1>
            <p className="mt-2 text-body-1 break-keep text-slate-700">공고에 적힌 근무 시간으로 골라 드려요.</p>
            <div role="radiogroup" aria-label="일하는 시간" className="mt-6 space-y-2">
              {times().map((h) => {
                const on = (w.h ?? "all") === h.id;
                const [title, sub] = h.id === "all" ? ["상관없어요", "모든 시간 공고를 볼게요"] : [h.label.split(" (")[0], h.label.match(/\((.+)\)/)?.[1] ?? ""];
                return (
                  <button key={h.id} type="button" role="radio" aria-checked={on} onClick={() => setW({ ...w, h: h.id })} className={cn(choice(on), "min-h-18 w-full justify-between py-3")}>
                    <span>
                      <span className="block">{title}</span>
                      {sub && <span className="block text-body-2 font-medium text-slate-600">{sub}</span>}
                    </span>
                    {on && <Check className="size-5 shrink-0" strokeWidth={2.6} aria-hidden />}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="sticky bottom-0 bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        {(step === "job" || step === "time") && w.d && w.c && (
          <p className="pb-2 text-center text-body-2 text-slate-700">
            지금 고른 조건 공고 <span className="font-semibold text-slate-900">{count(w)}건</span>
          </p>
        )}
        <button type="button" disabled={!ready} onClick={next} className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
          {step === "time" ? (fromMy ? "저장하기" : "다 골랐어요") : "다음"}
        </button>
      </div>
    </div>
  );
}
