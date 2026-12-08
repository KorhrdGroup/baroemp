import type { Metadata, Viewport } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLaunch, APP_HIDE_NATIVE_SPLASH_SCRIPT, APP_LAUNCH_SCRIPT } from "@/features/app-shell/app-launch";
import "./globals.css";

/*
  OG/Twitter 카드용 절대 URL 기준. 배포 도메인이 정해지면 NEXT_PUBLIC_SITE_URL 로 넘긴다.
  값이 없으면 로컬에서 metadataBase 경고가 뜨지만 배포가 아니어서 무해하다.
*/
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const siteTitle = "한평생 바로취업 | 중장년 취업 원스톱 플랫폼";
const siteDescription =
  "내게 맞는 일자리를 찾고 취업 성공까지 한 번에. 직업진단부터 채용정보, 지원금, 이력서 첨삭, 취업컨설팅까지 함께하는 한평생 바로취업입니다.";
/*
  이미지 파일명은 한글·공백이 없는 og-image.png 사본을 참조한다.
  원본(public/한평생 직업훈련 OG.png)은 그대로 두었고, 크롤러 호환성 때문에 사본을 쓴다.
*/
const ogImage = "/og-image.png";

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: siteTitle,
  description: siteDescription,
  openGraph: {
    type: "website",
    title: siteTitle,
    description: siteDescription,
    siteName: "한평생 바로취업",
    locale: "ko_KR",
    images: [{ url: ogImage, width: 1200, height: 630, alt: "한평생 바로취업 - 중장년 취업 원스톱 플랫폼" }],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: [ogImage],
  },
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
