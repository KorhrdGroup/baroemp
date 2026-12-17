/**
 * 정부24 원문에는 "www.kosmes.or.kr/…" 처럼 앞부분(https://) 없는 신청 주소가 섞여 온다(12-17 35건).
 * 그대로 열면 우리 사이트 안의 없는 화면으로 간다.
 */
export function withScheme(url: string): string {
  const u = url.trim();
  return /^(https?:|tel:|mailto:|\/)/i.test(u) ? u : `https://${u}`;
}

/**
 * 바깥 주소(고용24 · 정부24 원문 등)를 연다. 클릭 처리 안에서 바로(기다리지 말고) 불러야 한다.
 *
 * - 웹: 새 탭(window.open).
 * - 앱(Capacitor): 새 창(window.open)은 아이폰 웹뷰에서 열리지 않는 경우가 있어,
 *   지금 창을 그 주소로 보내는 방식으로 연다. 앱 껍데기는 allowNavigation 밖 주소로 가려는 이동을 막고
 *   휴대폰 기본 브라우저(사파리 · 크롬)로 넘긴다(apps/mobile/capacitor.config.ts). 앱 화면은 그대로 남는다.
 */
export function openExternalUrl(rawUrl: string): void {
  if (typeof window === "undefined" || !rawUrl) return;
  const url = withScheme(rawUrl);
  if (/BaroJobApp/.test(navigator.userAgent)) {
    window.location.href = url;
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
