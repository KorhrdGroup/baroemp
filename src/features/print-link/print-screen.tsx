"use client";

import { useEffect, useRef } from "react";
import { Download } from "lucide-react";

/**
 * 인쇄 화면(src/app/print/[token]) 겉틀. 위에 큰 "PDF로 저장" 단추와 한 줄 안내, 아래에 문서(웹 인쇄 사본과 같은 미리보기).
 * 들어오면 글꼴이 다 받아진 뒤 인쇄창을 한 번 스스로 띄운다. 브라우저가 막으면(누르지 않은 인쇄) 단추로 연다.
 * 인쇄 때는 globals.css 의 인쇄 규칙이 .print-document(문서)만 남긴다 — 단추 · 안내는 찍히지 않는다.
 */
export function PrintScreen({ title, children }: { title: string; children: React.ReactNode }) {
  const opened = useRef(false);

  // 브라우저는 보통 페이지 제목을 PDF 파일 이름으로 쓴다 — 문서 제목으로
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      timer = setTimeout(() => window.print(), 400);
    };
    // 글꼴(Pretendard)이 늦게 오면 기본 글꼴로 찍힌다. 기다리되 너무 오래면(3초) 그냥 연다
    const fonts = document.fonts?.ready ?? Promise.resolve();
    void Promise.race([fonts, new Promise((r) => setTimeout(r, 3000))]).then(open);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <main className="flex min-h-dvh flex-col bg-slate-100 print:min-h-0 print:bg-white">
      <div className="sticky top-0 z-10 bg-white px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 shadow-[0_1px_0_rgba(15,23,42,0.08)] print:hidden">
        <div className="mx-auto max-w-xl">
          <p className="truncate text-body-2 font-semibold text-slate-600">{title}</p>
          <button
            type="button"
            onClick={() => window.print()}
            className="mt-2 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
          >
            <Download className="size-5" aria-hidden />
            PDF로 저장
          </button>
          <p className="mt-2.5 text-body-3 font-medium break-keep text-slate-600">
            인쇄 화면에서 &lsquo;PDF로 저장&rsquo;(아이폰은 공유 → 파일에 저장)을 고르세요.
          </p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[210mm] px-3 py-6 print:p-0">{children}</div>
    </main>
  );
}
