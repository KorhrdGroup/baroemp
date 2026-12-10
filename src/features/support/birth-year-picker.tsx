"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";

/*
  출생연도 고르기(지원금 찾기 첫 질문, 웹 · 앱 공용).
  모양은 흔한 선택 칸 그대로: 칸을 누르면 아래에서 연도 목록이 올라오고, 한 해를 누르면 닫힌다.
  OS 선택 상자를 쓰지 않는 까닭은 하나 — 목록이 가장 젊은 해(올해 - 18)에서 시작해, 중장년 회원은 한참을 내려야
  자기 해가 나왔다(나이를 실감하게 하는 화면이기도 했다). 여기서는 목록을 1980년에 맞춰 연다(고른 값이 있으면 그 해에).
*/
const OLDEST = 1945;
const OPEN_AT = 1980;

export function BirthYearPicker({
  value,
  thisYear,
  onChange,
  tone = "web",
}: {
  value?: number;
  thisYear: number;
  onChange: (year: number) => void;
  /** 고른 줄의 색. 앱 질문 화면은 짙은 먹색, 웹은 파랑을 쓴다. */
  tone?: "web" | "app";
}) {
  const [open, setOpen] = useState(false);
  const youngest = thisYear - 18;
  const years = Array.from({ length: youngest - OLDEST + 1 }, (_, k) => youngest - k);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-15 w-full items-center justify-between rounded-xl border border-slate-300 bg-white px-4 text-left text-body-1",
          value ? "font-semibold text-slate-900" : "font-medium text-slate-500",
        )}
      >
        {value ? `${value}년생` : "연도 선택"}
        <ChevronDown className="size-5 shrink-0 text-slate-500" aria-hidden />
      </button>
      {open && (
        <YearSheet
          years={years}
          value={value}
          tone={tone}
          onPick={(y) => {
            onChange(y);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function YearSheet({
  years,
  value,
  tone,
  onPick,
  onClose,
}: {
  years: number[];
  value?: number;
  tone: "web" | "app";
  onPick: (year: number) => void;
  onClose: () => void;
}) {
  const startRef = useRef<HTMLButtonElement>(null);
  const startAt = value ?? OPEN_AT;

  useEffect(() => {
    // 열자마자 기준 해가 목록 가운데 오게 한다(움직임 없이 — 스르륵 내려가면 그것도 기다림이다).
    startRef.current?.scrollIntoView({ block: "center" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  // 질문 화면이 화면 전체를 덮는 층(fixed)이라, 그 위에 뜨도록 body 에 그린다.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="출생연도 선택"
      className="draft3-theme fixed inset-0 z-[70] flex items-end justify-center bg-black/40 motion-safe:animate-[ah-dim-in_.2s_ease-out]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[70vh] w-full max-w-xl flex-col rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] motion-safe:animate-[ah-sheet-in_.26s_cubic-bezier(.2,.8,.2,1)]"
      >
        <div className="flex h-15 shrink-0 items-center justify-between pr-2 pl-5">
          <p className="text-body-1 font-bold text-slate-900">출생연도</p>
          <button type="button" aria-label="닫기" onClick={onClose} className="flex size-12 items-center justify-center text-slate-700">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
          {years.map((y) => {
            const selected = y === value;
            return (
              <li key={y}>
                <button
                  ref={y === startAt ? startRef : undefined}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onPick(y)}
                  className={cn(
                    "flex h-14 w-full items-center justify-between rounded-xl px-4 text-body-1 tabular-nums",
                    selected
                      ? cn("bg-slate-100 font-bold", tone === "app" ? "text-slate-900" : "text-atomic-blue-600")
                      : "font-medium text-slate-800",
                  )}
                >
                  {y}년생
                  {selected && <Check className="size-5" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
