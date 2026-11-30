import type { CapacitorConfig } from "@capacitor/cli";

/**
 * 바로취업 앱 껍데기.
 * 화면은 만들지 않고 운영 사이트(job24.co.kr)를 그대로 띄운다. 사이트를 고치면 앱도 바로 바뀐다.
 *
 * - appId 는 스토어에 처음 올리는 순간 바꿀 수 없다. 그 전까지는 확정 전 (계획 문서 5번).
 * - allowNavigation 에 든 곳만 앱 안에서 열고, 나머지 주소(고용24 · 정부24 원문 등)는 휴대폰 기본 브라우저로 연다.
 *   카카오 · 네이버 로그인 화면은 앱 안에서 열어야 로그인 쿠키가 앱에 남는다.
 */
const config: CapacitorConfig = {
  appId: "kr.co.job24.baro",
  appName: "한평생 바로취업",
  webDir: "www",
  // 사이트가 "앱 안에서 열렸는지" 알 수 있게 붙인다. 앱 전용 처리는 이 표시로 나눈다.
  appendUserAgent: "BaroJobApp/0.1",
  backgroundColor: "#ffffff",
  server: {
    url: "https://www.job24.co.kr",
    cleartext: false,
    errorPath: "offline.html",
    allowNavigation: [
      "job24.co.kr",
      "www.job24.co.kr",
      "kauth.kakao.com",
      "accounts.kakao.com",
      "logins.daum.net",
      "nid.naver.com",
      "appleid.apple.com",
      "idmsa.apple.com",
    ],
  },
  android: {
    allowMixedContent: false,
  },
  ios: {
    // 사이트는 viewport-fit=cover 를 쓰지 않는다. 상태바 · 홈 표시줄 아래로 화면이 들어가지 않게 iOS 가 여백을 잡게 둔다.
    contentInset: "automatic",
    preferredContentMode: "mobile",
  },
  plugins: {
    // 시작 화면: 흰 바탕에 바로취업 로고 → 사이트가 뜰 시간(1.5초) 동안 보였다가 0.4초에 걸쳐 사라진다.
    // 그림은 resources/splash.png · icon-only.png 를 고친 뒤 `npm run assets` 로 다시 만든다.
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      launchFadeOutDuration: 400,
      backgroundColor: "#ffffff",
      showSpinner: false,
    },
    SystemBars: {
      // 안드로이드도 사이트가 상태바 밑으로 깔리지 않게 웹뷰에 여백을 준다 (viewport-fit 이 cover 가 아니면).
      insetsHandling: "native",
      style: "LIGHT",
    },
  },
};

export default config;
