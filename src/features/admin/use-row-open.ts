"use client";

import { useRouter } from "next/navigation";
import type { KeyboardEvent, MouseEvent } from "react";

/**
 * 표의 줄 전체를 링크처럼 쓰기 위한 속성 묶음(관리자 영업 리드 · 업셀링 분류).
 * - 글자를 끌어 고르는 중이면 이동하지 않는다(전화번호 복사).
 * - Cmd/Ctrl+클릭 · 휠 클릭은 새 탭으로 연다.
 * - Tab 으로 줄에 올라가 Enter 로 연다.
 */
export function useRowOpen() {
  const router = useRouter();
  const go = (href: string, newTab: boolean) => {
    if (newTab) window.open(href, "_blank", "noopener");
    else router.push(href);
  };
  return (href: string) => ({
    role: "link" as const,
    tabIndex: 0,
    onClick: (e: MouseEvent) => {
      if (window.getSelection()?.toString()) return;
      go(href, e.metaKey || e.ctrlKey);
    },
    // Windows 크롬은 링크가 아닌 곳의 휠 클릭에 자동 스크롤을 먼저 켜서 새 탭이 안 열릴 수 있다 → 막아 둔다.
    onMouseDown: (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    },
    onAuxClick: (e: MouseEvent) => {
      if (e.button === 1) go(href, true);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter") go(href, e.metaKey || e.ctrlKey);
    },
  });
}
