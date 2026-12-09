"use client";

import { type ReactNode, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 눌러서 펼치는 질문 줄(12/9). <details> + CSS 는 브라우저에 따라 툭 열려서, 높이를 0fr → 1fr 로 옮겨 어디서나 부드럽게.
 * 직업진단 결과 카드 · 사장님 지원자 · 포인트 동의 내용과 같은 0.3초 움직임.
 */
export function Fold({ q, children }: { q: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center gap-3 px-5 py-3 text-left">
        <span className="min-w-0 flex-1 text-body-1 font-semibold break-keep text-slate-900">{q}</span>
        <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-slate-400 transition-transform duration-300", open && "rotate-180")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </>
  );
}
