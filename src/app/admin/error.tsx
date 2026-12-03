"use client"; // 오류 경계는 클라이언트 컴포넌트여야 한다.

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";

/**
 * 관리자 화면을 그리다 오류가 났을 때(예: 상담 신청 목록을 DB 에서 못 불러옴).
 * 관리자 레이아웃(사이드바) 안에 그려지고, 영어 기본 오류 화면 대신 한국어 안내와 "다시 시도"를 보여 준다.
 */
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
        <TriangleAlert className="size-6" />
      </span>
      <h2 className="mt-4 text-title-3 font-bold text-slate-900">화면을 불러오지 못했어요</h2>
      <p className="mt-2 text-body-2 text-slate-600">
        잠시 후 다시 시도해 주세요. 계속 안 되면 개발 담당자에게 알려 주세요.
        {error.digest ? <span className="mt-1 block text-label-2 text-slate-400">오류 번호 {error.digest}</span> : null}
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-6 h-11 rounded-xl bg-atomic-blue-600 px-5 text-body-2 font-semibold text-white"
      >
        다시 시도
      </button>
    </div>
  );
}
