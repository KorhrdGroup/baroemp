"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, X } from "lucide-react";
import { AppSheet } from "./app-sheet";

/*
  앱 바로 지원하기를 마친 뒤 공고 상세로 돌아오면 띄우는 안내 시트(12/10).
  바로 지원 서버 액션(features/employer/apply-actions.ts)이 /jobs/{id}?applied=1(&pts=적립액) 으로 보낸다.
  - 이력서를 누구에게 보냈는지, 어디서 진행 상황을 보는지(마이 › 지원한 공고) 알려 준다.
  - 교육포인트가 쌓였으면 시트 안에 함께 적는다(따로 알림을 띄우면 시트와 겹친다).
  주소의 applied · pts 는 읽자마자 지운다 — 새로고침 · 뒤로 가기로 다시 뜨지 않게. pts 는 안내 문구일 뿐(적립은 서버에서 끝났다).
*/
export function AppAppliedSheet({ companyName }: { companyName: string }) {
  const [shown, setShown] = useState<{ points: number } | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("applied") !== "1") return;
    const pts = Number(url.searchParams.get("pts"));
    url.searchParams.delete("applied");
    url.searchParams.delete("pts");
    // 첫 인자를 null 로: Next 내부 표시가 든 history.state 를 넘기면 Next 가 기억한 주소는 옛것 그대로라
    // 새로고침 · 지원 취소 뒤 주소가 ?applied=1&pts= 로 되돌아와 시트가 다시 떴다(12/10 Opus 리뷰, upsell-view 와 같은 방식)
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    // 주소를 읽은 뒤 한 번 여는 것이라 effect 안에서 상태를 바꾼다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown({ points: Number.isInteger(pts) && pts > 0 && pts <= 100_000 ? pts : 0 });
  }, []);

  if (!shown) return null;
  return (
    <AppSheet label="지원 완료" onClose={() => setShown(null)} className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <div className="flex justify-end">
            <button type="button" aria-label="닫기" onClick={close} className="-mt-2 -mr-2 flex size-11 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="flex flex-col items-center text-center">
            <CheckCircle2 className="size-14 text-baro-blue" aria-hidden />
            <h2 className="mt-3 text-title-2 font-bold text-slate-900">지원했어요!</h2>
            <p className="mt-2 text-body-1 break-keep text-slate-700">
              <span className="font-semibold text-slate-900">{companyName}</span>에 이력서를 보냈어요.
              <br />
              사장님이 확인하면 <span className="font-semibold text-slate-900">마이 › 지원한 공고</span>에서 진행 상황을 볼 수 있어요.
            </p>
            {shown.points > 0 && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-baro-blue-50 px-4 py-3 text-body-2 font-semibold text-baro-blue-600">
                <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-baro-blue text-label-1 font-bold text-white">
                  P
                </span>
                교육포인트 {shown.points.toLocaleString("ko-KR")}P가 쌓였어요
              </p>
            )}
          </div>
          <div className="mt-6 flex flex-col gap-2">
            <Link href="/mypage/jobs?tab=applied" className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
              지원한 공고 보기
            </Link>
            <Link href="/jobs" className="flex h-14 items-center justify-center rounded-xl border border-slate-200 bg-white text-body-1 font-semibold text-slate-800">
              다른 공고 더 보기
            </Link>
          </div>
        </>
      )}
    </AppSheet>
  );
}
