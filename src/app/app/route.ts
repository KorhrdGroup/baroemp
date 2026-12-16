import { after, NextResponse, type NextRequest } from "next/server";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { readTouch } from "@/lib/acquisition/acquisition-cookies";
import { installStoreOf, isLinkBot, storeUrl } from "@/lib/acquisition/store-links";

/**
 * 앱 설치 링크: www.job24.co.kr/app?utm_source=instagram&utm_campaign=...
 * 광고 · 문자 · QR 에는 스토어 주소 대신 이 주소를 쓴다. 아이폰은 앱스토어, 안드로이드는 구글 플레이(게시 전이면 웹 홈)로 보내면서
 * 어느 경로에서 몇 번 눌렀는지 남긴다(관리자 > 통계 > 유입 경로). 설치까지 했는지는 스토어 통계에서 본다.
 * 로그인이 필요 없고, 무엇이 실패해도 보내는 일은 한다.
 */
export async function GET(request: NextRequest) {
  const ua = request.headers.get("user-agent");
  const store = installStoreOf(ua);
  const touch =
    readTouch({
      params: request.nextUrl.searchParams,
      pathname: request.nextUrl.pathname,
      referer: request.headers.get("referer"),
      host: request.headers.get("host"),
    })?.touch ?? null;

  const prefetch = /prefetch/i.test(`${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("purpose") ?? ""}`);
  if (request.method === "GET" && !prefetch && !isLinkBot(ua)) {
    const anonymousId = request.cookies.get("baro_anonymous_id")?.value.slice(0, 64);
    // 보낸 뒤에 적는다 — 저장이 늦어도 스토어가 바로 열리게.
    after(() =>
      logActivityEvent({
        anonymousId,
        eventType: "app_install_link_opened",
        metadata: { store, channel: touch?.utmSource ?? null, campaign: touch?.utmCampaign ?? null },
      }).catch(() => undefined),
    );
  }

  // 웹 홈으로 갈 때는 꼬리표를 떼도 된다 — 프록시가 이 요청에서 이미 쿠키에 남겼다.
  const target = storeUrl(store, touch, process.env.APP_STORE_PROVIDER_TOKEN) ?? new URL("/", request.url).toString();
  const response = NextResponse.redirect(target, 302);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
