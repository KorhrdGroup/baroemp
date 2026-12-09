"use client";

import { usePathname } from "next/navigation";
import { BottomTabBar } from "@/features/home-draft/bottom-tab-bar";

/*
  휴대폰 아래 탭 줄 (홈 시안과 같은 것). 시안 머리글은 좁은 화면에서 메뉴 · 마이페이지를 이 탭에 맡겨,
  세부 화면에도 두어야 길을 잃지 않는다.
  다만 자기 고정 단추(지원하기 · 다음 · 저장)가 화면 아래에 있는 곳에서는 겹치므로 감춘다 -
  경로로 알 수 있는 곳은 아래 목록으로, 한 경로 안에서 상태로 바뀌는 위저드(지원금 찾기)는
  globals.css 의 data-wizard 규칙으로 감춘다.
*/
const HIDDEN_PATTERNS = [
  /^\/jobs\/[^/]+$/, // 공고 상세
  /^\/benefits\/(?!result\/)[^/]+$/, // 지원제도 상세
  /^\/assessment\/.+/, // 진단 문항 · 결과
  /\/edit$/, // 이력서 · 자기소개서 편집기
  /^\/onboarding\//,
];

/** 앱에서만 아래에 고정 단추가 붙는 화면(웹은 같은 주소라도 고정 단추가 없어 탭을 둔다) */
const APP_HIDDEN_PATTERNS = [
  /^\/mypage\/account$/, // 앱 내 정보: 아래 붙은 "저장하기"(확정안 AccountScreen)
];

/** 위 감추는 목록에 걸려도 앱에서는 탭을 두는 화면. 앱 일자리 지도는 확정안처럼 아래 탭 위까지만 지도를 그린다(12/9 9차, 웹 지도는 화면 전체라 그대로 감춤) */
const APP_SHOWN_PATTERNS = [/^\/jobs\/map$/];

/** app = 앱 요청((site)/layout 의 isAppRequest). 앱에서만 확정안 탭(조금 높고 글자 큼 · 보던 탭 다시 누르면 맨 위로) */
export function SiteBottomTabs({ app = false }: { app?: boolean }) {
  const pathname = usePathname();
  if (HIDDEN_PATTERNS.some((p) => p.test(pathname)) && !(app && APP_SHOWN_PATTERNS.some((p) => p.test(pathname)))) return null;
  if (app && APP_HIDDEN_PATTERNS.some((p) => p.test(pathname))) return null;
  return (
    // draft3-theme: 고른 탭의 파랑이 세부 화면과 같은 바로취업 파랑으로 나오게 한다 (레이아웃에서 그려져 화면의 테마 밖이다).
    <div className="site-bottom-tabs draft3-theme lg:hidden" data-track-zone="하단탭">
      {/* 탭 줄(웹 64px · 앱 72px)이 푸터 끝을 가리지 않게 그만큼 비운다. */}
      <div aria-hidden className={app ? "h-[calc(4.5rem+env(safe-area-inset-bottom))]" : "h-[calc(4rem+env(safe-area-inset-bottom))]"} />
      <BottomTabBar app={app} />
    </div>
  );
}
