"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ExternalLink, Heart, Home, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { apply, toggleSave, useApplied, useSaved } from "./toast";

/** 뒤로: 목록에서 들어왔으면 그 자리로, 주소로 바로 열었으면 그 시안 목록으로. */
export function BackButton({ fallback, label = "뒤로" }: { fallback: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      aria-label={label ? undefined : "뒤로"}
      className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800"
    >
      <ChevronLeft className="size-6" aria-hidden />
      {label}
    </button>
  );
}

/**
 * C 상세 머리(당근 글 모양): 처음엔 그림 위에 단추만 떠 있고, 그림을 지나 내려가면 흰 바탕 · 제목 · 밑줄이 나타난다.
 */
export function FadeHeader({ fallback, home, title, after = 180 }: { fallback: string; home: string; title: string; after?: number }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > after);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [after]);
  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-30 mx-auto flex max-w-xl items-center gap-1 pt-[env(safe-area-inset-top)] pr-2 pl-1 transition-colors duration-200",
        solid ? "border-b border-border bg-white" : "border-b border-transparent bg-transparent",
      )}
    >
      <BackButton fallback={fallback} label="" />
      <p className={cn("min-w-0 flex-1 truncate text-body-1 font-semibold text-slate-900 transition-opacity", solid ? "opacity-100" : "opacity-0")} aria-hidden={!solid}>
        {title}
      </p>
      <Link href={home} aria-label="시안 홈으로" className="flex size-12 shrink-0 items-center justify-center text-slate-800">
        <Home className="size-6" aria-hidden />
      </Link>
    </header>
  );
}

/**
 * 아래에 붙은 찜 · 지원 단추. 시안마다 모양이 다르다.
 * A = 별 네모 + 지원하러 가기, B = "저장" 글자 단추 + 지원하러 가기, C = 하트 | 급여 | 지원하기(당근의 아래 줄 모양).
 * 지원하러 가기를 누르면 그 자리에서 포인트 알림을 띄우고, 실제 지원은 고용24 에서 마저 하도록 단추를 바꾼다
 * (바로 새 창으로 넘기면 알림을 못 본다). 시안이라 실제 찜 · 지원 기록은 남기지 않는다.
 */
export function ApplyBar({ v, star = false, jobId, sourceUrl, source, salaryType, salary }: { v: string; star?: boolean; jobId: string; sourceUrl?: string; source: string; salaryType: string; salary: string }) {
  const saved = useSaved(jobId);
  const applied = useApplied(jobId);
  const save = () => toggleSave(jobId);

  const goSource = (className: string, text: string) => (
    <a href={sourceUrl ?? "#"} target="_blank" rel="noopener noreferrer" className={cn("flex h-14 items-center justify-center gap-1.5 rounded-xl border border-slate-800 px-3 text-body-1 font-semibold whitespace-nowrap text-slate-900", className)}>
      {text}
      {/* 큰 글자(12/10)에서는 "고용24에서 지원하기"가 단추 테두리에 붙어 그림을 뺀다 */}
      <ExternalLink className="size-5 shrink-0 [html[data-zz-big]_&]:hidden" aria-hidden />
    </a>
  );
  const applyButton = (className: string, text: string) => (
    <button type="button" onClick={() => apply(jobId)} className={cn("h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white", className)}>
      {text}
    </button>
  );

  return (
    <>
      <div aria-hidden className="h-[calc(5.5rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        {applied && <p className="mx-auto max-w-xl px-5 pt-3 text-body-2 break-keep text-slate-700">지원 기록을 남겼어요. 실제 지원은 {source}에서 마무리해 주세요.</p>}
        <div className="mx-auto flex max-w-xl items-center gap-2 px-5 py-3">
          {v === "a" && (
            <>
              <button
                type="button"
                aria-pressed={saved}
                aria-label={saved ? "찜 취소" : "찜하기"}
                onClick={save}
                className={cn("flex size-14 shrink-0 items-center justify-center rounded-xl border", saved ? "border-baro-blue-100 bg-baro-blue-50 text-baro-blue" : "border-slate-300 text-slate-500")}
              >
                <Star className={cn("size-6", saved && "zz-pop fill-current")} aria-hidden />
              </button>
              {applied ? goSource("flex-1", `${source}에서 지원하기`) : applyButton("flex-1", "지원하러 가기")}
            </>
          )}
          {v === "b" && (
            <>
              <button
                type="button"
                aria-pressed={saved}
                onClick={save}
                className={cn("flex h-14 shrink-0 items-center gap-1.5 rounded-xl border px-4 text-body-1 font-medium text-slate-800", saved ? "border-slate-800" : "border-slate-300")}
              >
                {star ? (
                  <Star className={cn("size-5", saved && "zz-pop fill-baro-blue text-baro-blue")} aria-hidden />
                ) : (
                  <Heart className={cn("size-5", saved && "zz-pop fill-baro-blue text-baro-blue")} aria-hidden />
                )}
                {saved ? "찜 완료" : "찜하기"}
              </button>
              {applied ? goSource("flex-1", `${source}에서 지원하기`) : applyButton("flex-1", "지원하러 가기")}
            </>
          )}
          {v === "c" && (
            <>
              <button type="button" aria-pressed={saved} aria-label={saved ? "찜 취소" : "찜하기"} onClick={save} className="flex size-12 shrink-0 items-center justify-center text-slate-600">
                <Heart className={cn("size-7", saved && "zz-pop fill-baro-blue text-baro-blue")} aria-hidden />
              </button>
              <span aria-hidden className="h-9 w-px shrink-0 bg-slate-200" />
              <p className="min-w-0 flex-1 pl-2">
                <span className="block text-body-3 text-slate-600">{salaryType}</span>
                <span className="block truncate text-body-1 font-semibold text-slate-900">{salary}</span>
              </p>
              {applied ? goSource("shrink-0 px-4", source) : applyButton("shrink-0 px-6", "지원하기")}
            </>
          )}
        </div>
      </div>
    </>
  );
}
