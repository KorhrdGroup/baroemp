"use client";

import { usePathname } from "next/navigation";
import { BottomTabBar } from "@/features/home-draft/bottom-tab-bar";
import { BossTabBar, isBossTabRoot } from "@/features/app-ui/app-boss-tab-bar";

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
  /^\/consent$/, // 필수 동의 화면: 아래 붙은 "동의하고 시작하기"(동의 전에는 탭으로 옮겨도 다시 이 화면으로 온다)
];

/**
 * 앱에서만 탭을 감추는 화면(웹은 같은 주소라도 탭을 둔다).
 * - 마이 하위 화면: 확정안 my.tsx 는 마이 첫 화면에만 아래 탭을 둔다(12/9). 찜 · 지원 · 최근 본, 설정, 내 정보(아래 붙은 "저장하기"),
 *   출석 체크, 교육포인트 내역, 최근 7일 구직활동, 희망 조건 등 /mypage/ 아래 모두. 자기 머리 "← 마이"로 돌아간다
 * - 고객센터(/support): 앱에서는 마이 "고객센터" 줄로 오는 하위 화면(확정안 my/help)
 * - 앱 새 자기소개서: 아래 붙은 "다음 · 자기소개서 만들기"(확정안 CoverLetterNew)
 */
const APP_HIDDEN_PATTERNS = [
  /^\/mypage\/.+/, // 마이 하위 화면 전부(마이 첫 화면 /mypage 는 탭을 둔다)
  /^\/support$/, // 앱 고객센터
  /^\/cover-letter\/new$/, // 앱 새 자기소개서: 아래 붙은 "다음 · 자기소개서 만들기"(확정안 CoverLetterNew)
  /^\/(?:consulting|assessment)$/, // 앱 상담 신청 · 직업진단 시작: 아래 붙은 "상담 신청하기" · "직업진단 시작하기"(확정안 consulting · assessment)
  /^\/employer(?:\/.*)?$/, // 앱 사장님 화면: 탭 첫 화면 넷은 아래에서 사장님 탭(BossTabBar)으로 따로 그리고, 나머지(공고 올리기 · 사업자 확인 · 알림 · 완료)는 감춘다
];

/** 위 감추는 목록에 걸려도 앱에서는 탭을 두는 화면. 앱 일자리 지도는 확정안처럼 아래 탭 위까지만 지도를 그린다(12/9 9차, 웹 지도는 화면 전체라 그대로 감춤) */
const APP_SHOWN_PATTERNS = [/^\/jobs\/map$/];

/** app = 앱 요청((site)/layout 의 isAppRequest). 앱에서만 확정안 탭(조금 높고 글자 큼 · 보던 탭 다시 누르면 맨 위로) */
export function SiteBottomTabs({ app = false }: { app?: boolean }) {
  const pathname = usePathname();
  // 앱 사장님 모드(확정안 boss.tsx, 12/10): 홈 · 공고 관리 · 지원자 · 더보기 첫 화면에는 구직자 탭 대신 사장님 탭. 웹 /employer 는 그대로 구직자 탭
  if (app && isBossTabRoot(pathname)) {
    return (
      <div className="site-bottom-tabs draft3-theme lg:hidden" data-track-zone="사장님 하단탭">
        <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))]" />
        <BossTabBar />
      </div>
    );
  }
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
