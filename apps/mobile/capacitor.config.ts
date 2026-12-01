import type { CapacitorConfig } from "@capacitor/cli";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 사이트 저장소 맨 위 .env.local 에서 값 하나를 읽는다(cap sync 할 때만 돈다).
 * 네이버 로그인 SDK 는 client_secret 을 앱 안에 넣어야 해서(네이버 방식), 값은 git 에 두지 않고 여기서 읽어
 * cap sync 가 만드는 capacitor.config.json(ios · android 모두 .gitignore)에만 들어가게 한다.
 */
function siteEnv(name: string): string {
  if (process.env[name]) return process.env[name] as string;
  const file = join(__dirname, "..", "..", ".env.local");
  if (!existsSync(file)) return "";
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "") : "";
}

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
    // 로컬 개발 서버로 시험할 때만: BARO_APP_URL=http://localhost:3001 npx cap copy ios (평소에는 운영 주소)
    url: process.env.BARO_APP_URL ?? "https://www.job24.co.kr",
    cleartext: Boolean(process.env.BARO_APP_URL?.startsWith("http://")),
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
  // 푸시 플러그인(SPM) 패키지 이름 충돌 방지 — 플러그인 안내서대로.
  experimental: {
    ios: {
      spm: {
        packageOptions: {
          "@capacitor-firebase/messaging": { symlink: true },
        },
      },
    },
  },
  android: {
    allowMixedContent: false,
  },
  ios: {
    // 사이트가 viewport-fit=cover 로 상태바 · 홈 표시줄 아래까지 그리고 env(safe-area-inset-*) 로 직접 비운다.
    // (automatic 이면 iOS 가 위아래를 따로 비워, 남색 시작 화면 위에 흰 띠가 남고 마크 자리도 어긋났다.)
    contentInset: "never",
    preferredContentMode: "mobile",
  },
  plugins: {
    // 네이티브 정지 화면: 남색(#000A24) 바탕에 로고 · 슬로건(resources/splash.png = public/app/splash.png). 사이트가 첫 그림을 그리자마자 스스로 걷고
    // (src/features/app-shell/app-launch.tsx 의 APP_LAUNCH_SCRIPT) 같은 모습의 웹 스플래시 애니메이션으로 이어진다.
    // 사이트가 늦게 뜨거나 못 뜨면 4초 뒤 저절로 걷힌다.
    // 그림은 resources/splash.png · icon-only.png 를 고친 뒤 `npm run assets` 로 다시 만든다.
    SplashScreen: {
      launchShowDuration: 4000,
      launchAutoHide: true,
      launchFadeOutDuration: 0,
      backgroundColor: "#000A24",
      showSpinner: false,
      // 웹 스플래시(object-fit: cover)와 같은 방식으로 채워야 로고 자리가 맞는다. 기본값 FIT_XY 는 그림을 늘린다.
      androidScaleType: "CENTER_CROP",
    },
    // 카카오 로그인(plugins/kakao-login): 카카오톡 앱으로 바로 로그인. 카카오 개발자 콘솔 "한평생바로취업"(ID 1558261)의
    // 네이티브 앱 키 — 앱 안에 그대로 들어가는 공개용 키다. 바꾸면 ios Info.plist 의 kakao{키} URL 스킴과
    // android AndroidManifest 의 AuthCodeHandlerActivity 스킴도 함께 바꾼다.
    BaroKakaoLogin: {
      appKey: "d7476c24ef10e5718285730f04cebcc3",
    },
    // 네이버 로그인(plugins/naver-login): 네이버 앱으로 바로 로그인. 네이버 개발자센터의 웹 로그인과 같은 애플리케이션
    // (같은 Client ID)에 iOS · 안드로이드 환경을 추가해 쓴다. urlScheme 을 바꾸면 ios Info.plist 의 URL 스킴과
    // 네이버 개발자센터 iOS 설정의 "URL Scheme" 도 함께 바꾼다. 값이 비어 있으면 앱은 웹 네이버 로그인으로 돌아간다.
    BaroNaverLogin: {
      clientId: siteEnv("NAVER_CLIENT_ID"),
      clientSecret: siteEnv("NAVER_CLIENT_SECRET"),
      urlScheme: "barojobnaverlogin",
      appName: "한평생 바로취업",
    },
    // 푸시 알림(FCM). 앱을 보고 있을 때 온 알림도 휴대폰 알림으로 띄운다.
    FirebaseMessaging: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    SystemBars: {
      // 안드로이드도 사이트가 상태바 밑으로 깔리지 않게 웹뷰에 여백을 준다 (viewport-fit 이 cover 가 아니면).
      insetsHandling: "native",
      // 사이트가 viewport-fit=cover 라 처음부터 상태바 밑까지 채운다고 알려 둔다(첫 그림 직후 화면이 툭 밀리지 않게).
      initialViewportFitValueHint: "cover",
      style: "LIGHT",
    },
  },
};

export default config;
