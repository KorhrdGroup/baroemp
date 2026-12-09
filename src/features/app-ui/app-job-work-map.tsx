"use client";

import { useEffect, useRef, useState } from "react";
import { loadKakaoMaps } from "@/features/jobs/map/kakao-maps";
import { cn } from "@/lib/utils";
import { PinDot } from "./app-job-map-parts";

/*
  앱 공고 상세의 근무 위치 작은 지도(확정안 map.tsx WorkMap · detail-views.tsx "mt-4 h-40", 12/9). 공고에 좌표가 있을 때만 그린다(app-job-detail).
  확정안은 OSM 타일 그림이지만 운영은 앱 일자리 지도와 같은 카카오맵(loadKakaoMaps · 같은 키, 새 키 · 새 바깥 호출 없음).
  움직이지 않는 그림처럼 둔다(끌기 · 확대 끔, 화면 읽기에서 숨김 — 주소는 위 "일하는 곳" 줄에 글로 있다).
  가운데에 공고 핀(앱 지도와 같은 직종 동그라미, 고른 모양). 배율은 확정안 z15 ≈ 카카오 level 5.
  확정안의 "우리 집" 표시는 집 위치가 없어 뺀다. 지도를 못 불러오면 칸째 감춘다.
*/
const LEVEL = 5;

export function AppJobWorkMap({ lat, lng, category, className }: { lat: number; lng: number; category?: string | null; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    // 카카오 스크립트가 끝내 준비되지 않으면(maps.load 가 안 끝남) 회색 칸에 핀만 남지 않게 8초 뒤 칸째 숨긴다
    let ready = false;
    const giveUp = setTimeout(() => {
      if (live && !ready) setFailed(true);
    }, 8000);
    loadKakaoMaps()
      .then((maps) => {
        ready = true;
        if (!live || !box.current) return;
        box.current.replaceChildren();
        new maps.Map(box.current, {
          center: new maps.LatLng(lat, lng),
          level: LEVEL,
          draggable: false,
          scrollwheel: false,
          disableDoubleClickZoom: true,
        });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      clearTimeout(giveUp);
    };
  }, [lat, lng]);

  if (failed) return null;
  return (
    // inert: 화면 읽기에서 숨긴 칸 안의 카카오 로고 링크로 키보드 초점이 가지 않게
    <div aria-hidden inert className={cn("relative isolate overflow-hidden bg-[#EEF0F2]", className)}>
      <div ref={box} className="pointer-events-none absolute inset-0" />
      <span className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
        <PinDot category={category ?? null} on />
      </span>
    </div>
  );
}
