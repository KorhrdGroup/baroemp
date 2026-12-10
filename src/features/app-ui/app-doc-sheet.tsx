"use client";

import { type ReactNode, useState } from "react";
import { X } from "lucide-react";
import { AppSheet } from "./app-sheet";

/*
  앱에서 약관 · 방침 글을 "앱 안" 전체 판(AppSheet page)으로 보여 주는 단추.
  앱 껍데기는 새 창(target="_blank" · window.open)을 휴대폰 기본 브라우저로 넘겨 앱 밖 웹 화면이 열리고,
  같은 창 이동은 쓰던 화면(가입 입력 · 동의 체크)을 떠난다. 그래서 동의 · 입력 중인 화면에서는 이 판으로 연다(닫으면 그대로 돌아옴).
  글(children)은 서버 부품을 그대로 넘겨받는다. 꾸밈은 약관 화면(PolicyArticle)과 같은 h2 · ol · ul 선택자.
*/

const DOC =
  "space-y-6 text-body-2 leading-7 font-medium break-keep text-slate-700 [&_h2]:mb-2 [&_h2]:text-body-1 [&_h2]:font-semibold [&_h2]:text-slate-900 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5";

export function AppDocSheetButton({
  title,
  className,
  children,
  label,
}: {
  /** 판 위 제목 · 화면 읽기 이름 */
  title: string;
  className?: string;
  /** 판에 보일 글 */
  children: ReactNode;
  /** 단추 글자(없으면 title) */
  label?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={className}
      >
        {label ?? title}
      </button>
      {open && (
        <AppSheet
          page
          label={title}
          onClose={() => setOpen(false)}
          className="pt-[env(safe-area-inset-top)]"
        >
          {(close) => (
            <>
              <div className="mx-auto flex h-14 w-full max-w-xl shrink-0 items-center justify-between border-b border-slate-100 pr-2 pl-5">
                <h2 className="truncate text-title-3 font-semibold text-slate-900">
                  {title}
                </h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label="닫기"
                  className="flex size-12 shrink-0 items-center justify-center text-slate-700"
                >
                  <X className="size-6" aria-hidden />
                </button>
              </div>
              <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
                <div className={DOC}>{children}</div>
              </div>
            </>
          )}
        </AppSheet>
      )}
    </>
  );
}
