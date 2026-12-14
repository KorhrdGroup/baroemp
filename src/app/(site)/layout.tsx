import { SiteFooter } from "@/components/layout/site-footer";
import { SiteFooterGate } from "@/components/layout/site-footer-gate";
import { SiteBottomTabs } from "@/components/layout/site-bottom-tabs";
import { BookmarkMergeOnLogin } from "@/features/auth/bookmark-merge-on-login";
import { SessionSync } from "@/features/auth/session-sync";
import { SiteHeaderDraft } from "@/features/home-draft/site-header-draft";
import { AppTopBar } from "@/features/app-ui/app-top-bar";
import { AppLoginSheetHost } from "@/features/app-ui/app-login-sheet";
import { isSocialProviderConfigured } from "@/lib/auth/social-oauth";
import { AppPointsToast } from "@/features/app-ui/app-points-toast";
import { AppTextScaleHost } from "@/features/app-ui/app-text-scale";
import { AppPullRefresh } from "@/features/app-ui/app-pull-refresh";
import { UiEventTracker } from "@/features/activity/ui-event-tracker";
import { PointsCheckIn } from "@/features/points/points-checkin";
import { PointNotesFromCookie, PointsToast } from "@/features/points/points-toast";
import { getCurrentUser } from "@/lib/auth/session";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { consentRedirectPath, isDocumentRequest, needsTermsConsent, shouldRedirectToConsent } from "@/lib/consent/consent-gate";
import { REQUEST_PATH_HEADER } from "@/lib/consent/request-path";
import { ConsentGate } from "@/features/consent/consent-gate";
import { LocationConsentHost } from "@/features/location-consent/location-consent-host";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { APP_TEXT_SCALE_SCRIPT } from "@/lib/app-shell/text-scale";
import { appHomeVariant } from "@/lib/experiments/home-ab-server";
import { homeAbShareOfB } from "@/lib/experiments/home-ab";
import { cn } from "@/lib/utils";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [user, inApp, showPoints, h] = await Promise.all([getCurrentUser(), isAppRequest(), pointsVisible(), headers()]);
  /*
    필수 동의(이용약관 · 개인정보 수집·이용)를 하지 않은 로그인 회원은 /consent 를 먼저 거친다(lib/consent/consent-gate.ts).
    동의 값은 getCurrentUser 가 이름 · 역할과 같은 한 번의 읽기로 가져온다(요청마다 읽기를 늘리지 않음).
    지금 경로는 proxy 가 머리글(REQUEST_PATH_HEADER)로 넘긴다. 레이아웃은 화면 안 이동 때 다시 그려지지 않아 그때는 ConsentGate 가 보낸다.
  */
  const needsConsent = Boolean(user) && needsTermsConsent(user?.termsAgreedAt);
  if (needsConsent) {
    const requested = h.get(REQUEST_PATH_HEADER) ?? "";
    const pathname = requested.split("?")[0];
    if (
      pathname &&
      shouldRedirectToConsent({
        signedIn: true,
        termsAgreedAt: user?.termsAgreedAt,
        pathname,
        serverAction: h.has("next-action"),
        documentRequest: isDocumentRequest(h.get("sec-fetch-dest"), h.get("accept")),
      })
    ) {
      redirect(consentRedirectPath(requested));
    }
  }
  return (
    /*
      디자인 리뉴얼: 세부 화면도 두 홈 시안(/draft · /draft2)과 같은 머리글 · 쿨그레이를 쓴다 -
      어느 시안에서 들어와도 머리글이 바뀌지 않게. 휴대폰 아래 탭 줄도 같이 두되, 고정 단추가 있는 화면에서는 SiteBottomTabs 가 감춘다.
      ah-app:앱 안에서만 붙는 표시. 앱 확정안의 글자색 · 줄 간격 · 누름 움직임 · 시트 움직임이 이 아래에서만 걸린다(globals.css .ah-app).
      모바일웹 · PC 웹에는 붙지 않아 그대로다.
    */
    <div className={cn("draft-cool-grey flex min-h-screen flex-col bg-white", inApp && "ah-app")}>
      {/* 앱 큰 글씨(마이 "글자 크기"): 첫 그림 전에 <html> 에 확대 · data-ah-big 을 단다(깜빡임 없이). 이 기기에 저장한 값만 읽는다. 웹에는 넣지 않는다 */}
      {inApp && <script dangerouslySetInnerHTML={{ __html: APP_TEXT_SCALE_SCRIPT }} />}
      {/* /draft3 머리글(시안 D)로 맞춘다 - 홈 시안에서 세부 화면으로 넘어가도 머리글이 바뀌지 않게. */}
      {/* 앱 안에서는 웹 머리글 대신 앱 전용 위쪽 줄(로고 · 제목 · 뒤로). 모바일웹은 그대로. */}
      {inApp ? (
        <AppTopBar signedIn={Boolean(user)} homeVariant={await appHomeVariant()} homeAbShare={homeAbShareOfB()} />
      ) : (
        <SiteHeaderDraft look="draft3" user={user ? { name: user.name, email: user.email, role: user.role } : null} />
      )}
      {/* 앱 위로 당겨서 새로고침(토스처럼 위쪽 줄 아래가 벌어지며 빙글이). 웹에는 두지 않는다 */}
      {inApp && <AppPullRefresh />}
      {/* 세션이 끊기거나 다른 탭에서 바뀌어도 헤더가 서버 상태 그대로 남지 않게 한다. */}
      <SessionSync serverHasUser={Boolean(user)} />
      {needsConsent && <ConsentGate />}
      {/* 위치기반서비스 동의 창(내 주변 공고 · 지도 내 위치를 처음 쓸 때). 회원은 서버 값, 비회원은 이 기기 저장 */}
      <LocationConsentHost signedIn={Boolean(user)} consentAt={user ? user.locationConsentAt : undefined} variant={inApp ? "app" : "web"} />
      {user && <BookmarkMergeOnLogin />}
      {/* 내용이 짧은 화면도 푸터 위까지 바탕색이 차게: 바로 아래에 .page-fill 을 둔 화면만 세로로 늘린다(다른 화면 배치는 그대로). */}
      {/*
        .page-gray: 회색 바탕으로 끝나는 화면이 스스로 붙이는 표시. 키 큰 화면에서 내용이 짧으면 내용과 푸터 사이에
        흰 바탕이 드러나서, 그 화면에서는 main 바탕을 같은 회색으로 깐다. 화면 배치는 건드리지 않는다.
      */}
      <main className="flex-1 has-[.page-gray]:bg-baro-page has-[>.page-fill]:flex has-[>.page-fill]:flex-col">{children}</main>
      {/* 앱에는 회사 정보 푸터를 두지 않는다(약관 · 회사 정보는 앱 홈 아래와 마이에서). */}
      {!inApp && (
        <SiteFooterGate>
          <SiteFooter />
        </SiteFooterGate>
      )}
      <SiteBottomTabs app={inApp} />
      {/* 화면 이동 · 버튼 누름 기록(웹 · 앱 모두). 앱인지는 서버가 User-Agent 로 붙인다. */}
      <UiEventTracker />
      {/* 교육포인트: 하루 한 번 출석 자동 처리 + 적립 알림. 12-10 부터 앱에서만(pointsVisible). */}
      {showPoints && (
        <>
          <PointsCheckIn userId={user?.id ?? null} />
          {/* 적립 알림: 앱은 확정안 카드 모양(아래 탭 위), 웹은 알약 모양 그대로 */}
          {inApp ? <AppPointsToast /> : <PointsToast />}
          {/* 서버가 적립하고 남긴 쪽지(가입 축하 · 희망 조건 · 진단 · 이력서)를 알린다 — 12-14 안드로이드 테스트: 3,000P 알림이 없었음 */}
          <PointNotesFromCookie />
        </>
      )}
      {/* 앱 큰 글씨: 화면을 옮기거나 값을 바꿀 때 확대를 맞추고, 큰 글씨면 낱말 묶음을 붙인다(app-ui/app-text-scale.tsx). 웹에는 두지 않는다. */}
      {inApp && <AppTextScaleHost />}
      {/* 앱 로그인 시트: 손님이 찜 등을 누르면 askLogin 으로 띄운다(app-ui/app-login-sheet.tsx). 웹에는 두지 않는다. */}
      {inApp && <AppLoginSheetHost signedIn={Boolean(user)} apple={isSocialProviderConfigured("apple")} showPoints={showPoints} />}
    </div>
  );
}
