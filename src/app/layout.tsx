import type { Metadata, Viewport } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLaunch, APP_HIDE_NATIVE_SPLASH_SCRIPT, APP_LAUNCH_SCRIPT } from "@/features/app-shell/app-launch";
import { SITE_DESCRIPTION, SITE_TITLE, shareMetadata } from "@/lib/seo/page-metadata";
import "./globals.css";

/*
  OG/Twitter 카드용 절대 URL 기준. 배포 도메인이 정해지면 NEXT_PUBLIC_SITE_URL 로 넘긴다.
  값이 없으면 로컬에서 metadataBase 경고가 뜨지만 배포가 아니어서 무해하다.
*/
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  // 화면이 따로 정하지 않으면 쓰는 기본값. 대표 주소(canonical)는 여기 두지 않는다(lib/seo/page-metadata.ts 설명).
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  ...shareMetadata(SITE_TITLE, SITE_DESCRIPTION),
  // 네이버 서치어드바이저 사이트 소유 확인(www.job24.co.kr). 지우면 소유 확인이 풀린다.
  verification: {
    other: { "naver-site-verification": "7f9469fa99efd793f3b9c2c91993e8e99b3ab6e7" },
  },
};

/*
  viewport-fit=cover: 앱(아이폰 · 안드로이드)에서 화면을 상태바 · 홈 표시줄 아래까지 채운다.
  가려지는 자리는 env(safe-area-inset-*) 만큼 비워 둔다(머리글 · 붙박이 띠 · 아래 탭). 웹 브라우저 세로 화면에서는 위 여백이 0 이라 그대로다.
*/
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // 앱 안이면 첫 그림 전에 스크립트가 <html> 에 in-app · app-launch 를 붙인다(서버 HTML 과 달라지는 것이 정상).
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-white text-foreground pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {/* 앱 시작 화면을 첫 그림부터 켜는 짧은 스크립트. 웹 브라우저에서는 아무것도 하지 않는다. */}
        <script dangerouslySetInnerHTML={{ __html: APP_LAUNCH_SCRIPT }} />
        {/* 스플래시 · 온보딩은 페이지 본문보다 먼저 읽혀야 첫 그림부터 덮는다(fixed 라 자리는 상관없다). */}
        <AppLaunch />
        <script dangerouslySetInnerHTML={{ __html: APP_HIDE_NATIVE_SPLASH_SCRIPT }} />
        <link
          rel="preconnect"
          href="https://cdn.jsdelivr.net"
          crossOrigin="anonymous"
        />
        {/* Pretendard - 본문·제목 공통 서체. 한글 글자수가 많아 동적 서브셋본 사용 */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
          precedence="default"
        />
        {/* 앱에서 화면이 상태바 밑까지 차므로, 내려간 내용이 시계 · 배터리 글자와 겹치지 않게 그 자리만 흰 판으로 덮는다. 웹에서는 높이 0.
            z-45: 붙박이 띠(z-30)보다 위, 다이얼로그 · 시트의 어두운 덮개(z-50)보다 아래. */}
        <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[45] h-[env(safe-area-inset-top)] bg-white" />
        <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
      </body>
    </html>
  );
}
