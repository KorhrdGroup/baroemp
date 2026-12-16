import type { AcquisitionTouch } from "./acquisition-cookies";

/** 앱 내려받기 주소. 화면 · 검색엔진 정보(lib/seo/page-metadata.ts) · 앱 설치 링크(/app)가 함께 쓴다. */
export const APP_STORE_URL = "https://apps.apple.com/kr/app/id6840857974";
/** 구글 플레이는 아직 게시 전이라 주소가 열리지 않는다(404). 게시되면 "https://play.google.com/store/apps/details?id=kr.co.job24.baro" 로 바꾼다. */
export const PLAY_STORE_URL: string | null = null;

export type InstallStore = "ios" | "android" | "web";

/** 누른 기기에 맞는 곳. 아이패드는 맥처럼 보여 맥도 앱스토어로 보낸다. 그 밖의 컴퓨터는 웹 홈. */
export function installStoreOf(userAgent: string | null | undefined): InstallStore {
  const ua = userAgent ?? "";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod|Macintosh/i.test(ua)) return "ios";
  return "web";
}

/** 링크 미리보기 · 검색 로봇. 사람이 누른 게 아니라 세지 않는다. */
export function isLinkBot(userAgent: string | null | undefined): boolean {
  return !userAgent || /(?<!cu)bot|crawl|spider|scrap|preview|inspectiontool|googleother|lighthouse|compatible; daum|facebookexternalhit|kakaotalk-scrap|yeti|slurp|curl|wget|python|headless/i.test(userAgent);
}

/**
 * 스토어 주소에 광고 이름을 붙인다. 스토어가 이 이름별 설치 수를 세어 준다.
 * - 앱스토어: pt(App Store Connect 의 제공자 번호)와 ct(캠페인 이름, 40자)가 함께 있어야 "분석 > 캠페인"에 잡힌다.
 * - 구글 플레이: referrer 에 utm 값을 넣으면 "스토어 실적"의 UTM 소스 · 캠페인에 잡힌다.
 * 보낼 스토어가 없으면(게시 전 · 컴퓨터) null.
 */
export function storeUrl(store: InstallStore, touch: AcquisitionTouch | null, providerToken?: string): string | null {
  if (store === "ios") {
    const url = new URL(APP_STORE_URL);
    const name = [touch?.utmSource, touch?.utmCampaign].filter(Boolean).join("-").slice(0, 40);
    if (providerToken && name) {
      url.searchParams.set("pt", providerToken);
      url.searchParams.set("ct", name);
      url.searchParams.set("mt", "8");
    }
    return url.toString();
  }
  if (store === "android" && PLAY_STORE_URL) {
    const url = new URL(PLAY_STORE_URL);
    if (touch?.utmSource) {
      const referrer = new URLSearchParams({ utm_source: touch.utmSource, utm_medium: touch.utmMedium ?? "link" });
      if (touch.utmCampaign) referrer.set("utm_campaign", touch.utmCampaign);
      url.searchParams.set("referrer", referrer.toString());
    }
    return url.toString();
  }
  return null;
}
