# 바로취업 앱 껍데기 (Capacitor 8)

앱 화면은 따로 만들지 않는다. 운영 사이트 **https://www.job24.co.kr** 을 앱 안에 그대로 띄운다.
사이트를 고치면 앱도 바로 바뀐다(스토어 재심사 없음). 계획: `docs/superpowers/plans/2026-11-30-mobile-app.md`

| 항목 | 값 |
|---|---|
| 앱 ID | `kr.co.job24.baro` (스토어 첫 업로드 전까지는 바꿀 수 있음) |
| 앱 이름 | 한평생 바로취업 |
| 사이트가 앱을 알아보는 표시 | User-Agent 끝에 `BaroJobApp/0.1` |
| 인터넷 끊김 화면 | `www/offline.html` |
| 앱 안에서 여는 주소 | job24.co.kr, 카카오 · 네이버 로그인 화면. 나머지는 휴대폰 기본 브라우저 |

## 처음 한 번

```bash
cd apps/mobile
npm install
```

## 설정을 바꾼 뒤 (capacitor.config.ts, www/)

```bash
npm run sync   # cap sync + iCloud 가 만든 "이름 2" 사본 지우기(남아 있으면 안드로이드 빌드가 깨진다)
```

로컬 개발 서버로 앱을 시험할 때: `BARO_APP_URL=http://localhost:3001 npx cap copy` (안드로이드 에뮬레이터는 `adb reverse tcp:3001 tcp:3001` 먼저). 시험이 끝나면 꼭 `npm run sync` 로 운영 주소로 되돌린다.

## 아이폰 (맥 + Xcode)

```bash
npx cap open ios      # Xcode 가 열리면 위쪽에서 시뮬레이터를 고르고 ▶
```

실제 아이폰에 설치하거나 TestFlight 에 올리려면 Apple Developer 계정(팀)이 Xcode 에 연결돼 있어야 한다.

## 안드로이드

Android Studio 를 먼저 설치한다. 빌드는 **Java 21** 로 한다(Android Studio 에 든 Java 25 는 Gradle 8.14 가 못 읽는다).

```bash
brew install openjdk@21
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
cd android && ./gradlew assembleDebug   # app/build/outputs/apk/debug/app-debug.apk
```

```bash
npx cap open android  # Android Studio 가 열리면 기기 · 에뮬레이터를 고르고 ▶
```

## 저장소에 올리지 않는 것 (.gitignore)

- 안드로이드 서명 키(`*.keystore`, `*.jks`) — 잃으면 앱 업데이트가 영영 막힌다. 회사 금고에 따로 보관.
- Firebase 서비스 계정 JSON(`*firebase-adminsdk*.json`) — 서버 발송용 비밀키. 저장소에 두지 않고 Vercel 환경변수로만.

Firebase 앱 설정 파일(`android/app/google-services.json`, `ios/App/App/GoogleService-Info.plist`)은 앱 안에 그대로 들어가는
공개 값이라 저장소에 둔다(Firebase 공식 안내). 아이폰 빌드는 이 파일이 없으면 실패한다.

## 푸시 알림

- 앱: `@capacitor-firebase/messaging`. 사이트 쪽 코드는 `src/features/app-shell/app-push.ts`(토큰 등록 · 알림 눌러 이동), 온보딩 마지막 장 "알림 받기".
- 서버: `src/lib/push/fcm.ts` (`sendPushToUsers`, `sendPushToTokens`). 환경변수 `FIREBASE_SERVICE_ACCOUNT`(서비스 계정 JSON 한 줄).
- 기기 목록: Supabase `push_tokens` (마이그레이션 0078).
- 아이폰은 Firebase 콘솔 → 클라우드 메시징에 APNs 키(AuthKey_7UD2Q9MM9K.p8, Team F64432HH9A)를 올려 둬야 간다.
- 시험 발송: `node --env-file=.env.local scripts/send-test-push.mjs [대수] [열 경로]`
