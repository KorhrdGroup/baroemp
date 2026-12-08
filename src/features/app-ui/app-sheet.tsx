"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/*
  앱 바텀시트 · 화면 전체 판 공통 틀(확정안 motion.tsx SheetFrame 을 옮김, 12/8).
  열 때 아래에서 올라오고 뒤가 서서히 어두워지며, 닫을 때도 내려가는 움직임이 끝난 뒤에 onClose 를 부른다(곧바로 없애면 툭 사라진다).
  안에서 닫는 단추는 children 에 넘겨 주는 close 를 쓴다. 움직임 값은 globals.css 의 .ah-backdrop · .ah-sheet(앱에서만 쓰는 이름).
  page = 뒤를 덮지 않고 화면 전체를 채우는 판.

  시안에 더한 것(접근성): 뒤 배경을 누르거나 Escape 로 닫힘, 열면 판 안으로 포커스가 들어가고 Tab 은 판 안에서만 돈다,
  닫히면 연 단추로 포커스를 되돌린다. 닫힘 움직임 끝 알림이 오지 않아도(화면이 가려진 사이 등) 잠시 뒤 닫는다.
  판은 body 바로 아래에 그린다(portal): 화면 안 어디서 열어도 아래 탭(z-50) · 움직이는 부모(쌓임 맥락)에 가리지 않게.
  그래서 누른 뒤에만 그려야 한다(서버가 열린 채로 그리는 쓰임은 없다). 열려 있는 동안 뒤 화면은 스크롤되지 않는다.
*/

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
/** 닫힘 움직임(.22s)보다 조금 길게. 움직임 끝 알림이 안 와도 이 뒤엔 닫는다 */
const CLOSE_FALLBACK_MS = 400;

/** 열려 있는 시트 수. 여러 장이 겹쳐도 첫 장이 열릴 때 잠그고 마지막 장이 닫힐 때만 푼다 */
let openSheets = 0;
let overflowBefore = "";

export function AppSheet({
  label,
  onClose,
  page = false,
  locked = false,
  className,
  children,
}: {
  /** 화면 읽기 프로그램이 읽는 판 이름 */
  label: string;
  /** 닫힘 움직임이 끝난 뒤 한 번 부른다. 여기서 판을 화면에서 뺀다 */
  onClose: () => void;
  page?: boolean;
  /** 참이면 바깥 누름 · Escape · 안의 close 로 닫히지 않는다(앱 로그인 진행 중 등) */
  locked?: boolean;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const closed = useRef(false);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const lockedRef = useRef(locked);
  useEffect(() => {
    lockedRef.current = locked;
  });
  const close = () => {
    if (!locked) setClosing(true);
  };
  const finish = () => {
    if (closed.current) return;
    closed.current = true;
    onCloseRef.current();
  };

  // 열 때 판 안으로, 닫히면(화면에서 빠지면) 연 단추로 포커스
  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    panel.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);

  // 열려 있는 동안 뒤 화면 스크롤 잠금(아이폰 웹뷰에서 어두운 배경을 끌면 뒤가 따라 움직이던 것)
  useEffect(() => {
    const root = document.documentElement;
    if (openSheets++ === 0) {
      overflowBefore = root.style.overflow;
      root.style.overflow = "hidden";
    }
    return () => {
      if (--openSheets === 0) root.style.overflow = overflowBefore;
    };
  }, []);

  // Escape 로 닫기, Tab 은 판 안에서만
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!lockedRef.current) setClosing(true);
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => {
      if (closed.current) return;
      closed.current = true;
      onCloseRef.current();
    }, CLOSE_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [closing]);

  // body 아래로 빠져나가도 앱 바탕(.ah-app 글자색 · 줄 간격 · 누름 움직임)을 그대로 받게 같은 표시로 감싼다. contents 라 상자는 생기지 않는다
  return createPortal(
    <div className="draft-cool-grey ah-app contents">
      <div
        className={cn(
          "ah-backdrop fixed inset-0 z-[60] flex items-end",
          !page && "bg-black/50",
          closing && "ah-out",
        )}
        onClick={page ? undefined : close}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) finish();
        }}
      >
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "ah-sheet w-full overscroll-contain outline-none",
            page
              ? "flex h-full flex-col bg-white"
              : "mx-auto max-w-xl rounded-t-[20px] bg-white",
            className,
          )}
        >
          {children(close)}
        </div>
      </div>
    </div>,
    document.body,
  );
}
