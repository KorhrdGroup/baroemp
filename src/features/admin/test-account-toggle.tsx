"use client";

import { useState, useTransition } from "react";
import { setTestAccountAction } from "@/app/admin/actions";

/**
 * 회원 상세 > 테스트 계정 표시/해제(이사님 요청 11번).
 * 지우지 않고 표시만 한다. 표시하면 통계 · 영업 리드 · 업셀링 숫자와 회원 목록 기본 보기에서 빠진다.
 */
export function TestAccountToggle({ userId, isTest }: { userId: string; isTest: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = () => {
    const next = !isTest;
    const ok = window.confirm(
      next
        ? "이 회원을 테스트 계정으로 표시할까요?\n통계 · 영업 리드 · 업셀링 숫자와 회원 목록 기본 보기에서 빠집니다. (회원 정보는 지워지지 않습니다)"
        : "테스트 계정 표시를 해제할까요?\n다시 통계 · 영업 리드 · 업셀링 숫자에 들어갑니다.",
    );
    if (!ok) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await setTestAccountAction(userId, next);
        if (!result.ok) setError(result.error);
      } catch {
        setError("바꾸지 못했습니다. 관리자 계정으로 다시 로그인해 주세요.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className={
          isTest
            ? "h-8 rounded-md border border-[#D0D5DD] bg-white px-3 text-[13px] font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-50"
            : "h-8 rounded-md border border-[#FECDCA] bg-white px-3 text-[13px] font-medium text-[#B42318] hover:bg-[#FEF3F2] disabled:opacity-50"
        }
      >
        {pending ? "바꾸는 중..." : isTest ? "테스트 계정 표시 해제" : "테스트 계정으로 표시"}
      </button>
      {error && <p className="text-label-2 text-red-600">{error}</p>}
    </div>
  );
}
