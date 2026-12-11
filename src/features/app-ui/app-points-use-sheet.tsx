"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { pointsToNextUnit, usableAmount, USE_PLACES } from "@/lib/points/use-places";
import { AppArt } from "./app-art";
import { MyCoin } from "./app-my-parts";
import { UseAmountTags } from "./app-point-use-parts";
import { AppSheet } from "./app-sheet";

/*
  홈 교육포인트 쓰는 곳 시트(확정안 variant-b.tsx UseSheet final · FinalUse, 12/9 1단계). 홈 "내 교육포인트" 칸을 누르면 뜬다.
  내 교육포인트 · 지금 쓸 수 있는 양(1만P 단위) · 두 곳 줄마다 "쓰기"(→ 쓰기 화면, 그 곳을 고른 채 ?start=).
  1만P 미만이면 "쓰기"는 회색 글자로만. 학점은행제를 닫았으면(POINT_USE_CREDIT_OFF) 그 줄을 숨긴다.
  아래 "내역 보기"는 운영에 더한 것 — 칸이 예전처럼 내역으로 가던 길을 시트 안에 남긴다.
*/

const n = (v: number) => v.toLocaleString("ko-KR");

export function AppPointsUseSheet({ points, creditOff, onClose }: { points: number; creditOff: boolean; onClose: () => void }) {
  const usable = usableAmount(points);
  return (
    <AppSheet label="교육포인트 쓰는 곳" onClose={onClose} className="max-h-[88dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-title-3 font-semibold text-slate-900">교육포인트 쓰는 곳</h2>
              <p className="mt-1 text-body-2 break-keep text-slate-600">모은 교육포인트는 1만P부터 아래 두 곳에서 쓸 수 있어요. 1P는 1원이에요.</p>
            </div>
            <button type="button" onClick={close} aria-label="닫기" className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-600">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <p className="mt-5 flex items-baseline justify-between">
            <span className="text-body-1 text-slate-700">내 교육포인트</span>
            <span className="flex items-center gap-1.5 text-title-2 font-bold text-slate-900">
              <MyCoin className="size-6" />
              {n(points)}P
            </span>
          </p>
          {usable ? (
            <p className="mt-1 flex items-baseline justify-between text-body-2 text-slate-700">
              지금 쓸 수 있는 교육포인트
              <span className="font-semibold text-slate-900">{n(usable)}P</span>
            </p>
          ) : (
            <p className="mt-1 text-body-2 text-slate-700">{n(pointsToNextUnit(points))}P 더 모으면 쓸 수 있어요</p>
          )}
          <ul className="mt-4 divide-y divide-border rounded-card border border-border px-5">
            {/* 닫은 곳(학점은행제 스위치)은 줄째 숨긴다 — "준비 중" 표시는 애플 심사 2.1(미완성 기능)에 걸린다 */}
            {USE_PLACES.filter((p) => !(p.id === "credit" && creditOff)).map((p) => {
              return (
                <li key={p.id} className="flex items-center gap-4 py-4">
                  <AppArt name={p.art} className="size-12 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-semibold break-keep text-slate-900">{p.label}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{p.org}에서 써요</span>
                    <UseAmountTags amounts={p.amounts} className="mt-1.5" />
                  </span>
                  {/* 연한 파랑 채운 단추(확정안 12/4): 홈 출석(테두리 알약)과 갈리게 */}
                  {usable ? (
                    <Link
                      href={`/mypage/points/use?start=${p.id}`}
                      className="flex h-11 shrink-0 items-center rounded-xl bg-baro-blue-50 px-4 text-body-2 font-semibold text-baro-blue"
                    >
                      쓰기
                    </Link>
                  ) : (
                    <span className="flex h-11 shrink-0 items-center rounded-xl bg-slate-100 px-4 text-body-2 font-medium whitespace-nowrap text-slate-500">
                      쓰기
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-body-2 break-keep text-slate-600">교육포인트는 출석 · 공고 찜 · 지원으로 모여요.</p>
          <Link href="/mypage/points" className="mt-3 flex h-12 items-center justify-center rounded-xl bg-baro-field text-body-2 font-semibold text-slate-800">
            쌓고 쓴 내역 보기
          </Link>
        </>
      )}
    </AppSheet>
  );
}
