"use client";

import { type ReactNode, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 시안의 바텀시트 · 화면 전체 판 공통 틀. 열 때 아래에서 올라오고 뒤가 서서히 어두워지며,
 * 닫을 때도 내려가는 움직임이 끝난 뒤에 onClose 를 부른다(곧바로 없애면 툭 사라진다).
 * 안에서 닫는 단추는 children 에 넘겨 주는 close 를 쓴다. 움직임 값은 layout.tsx 의 .zz-backdrop · .zz-sheet.
 * page = 뒤를 덮지 않고 화면 전체를 채우는 판(B 조건 바꾸기).
 */
export function SheetFrame({
  label,
  onClose,
  page = false,
  closeButton = !page,
  className,
  children,
}: {
  label: string;
  onClose: () => void;
  page?: boolean;
  /** 오른쪽 위 X(12/9: 바텀시트마다 닫는 길이 있게). 안에 X 를 따로 둔 시트는 false */
  closeButton?: boolean;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [closing, setClosing] = useState(false);
  const close = () => setClosing(true);
  return (
    <div
      className={cn("zz-backdrop fixed inset-0 z-50 flex items-end", !page && "bg-black/50", closing && "zz-out")}
      onClick={page ? undefined : close}
      onAnimationEnd={(e) => {
        if (closing && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className={cn("zz-sheet w-full", page ? "flex h-full flex-col bg-white" : "mx-auto max-w-xl rounded-t-[20px] bg-white", className)}
      >
        {/* 오른쪽 위에 띄워 두어 제목 글이 X 를 비켜 흐른다 */}
        {closeButton && (
          <button type="button" onClick={close} aria-label="닫기" className="float-right -mt-2 -mr-2 ml-2 flex size-11 items-center justify-center text-slate-600">
            <X className="size-6" aria-hidden />
          </button>
        )}
        {children(close)}
      </div>
    </div>
  );
}
