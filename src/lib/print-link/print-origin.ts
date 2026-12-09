/**
 * 인쇄 주소를 여는 곳. 앱은 job24.co.kr · www.job24.co.kr 을 앱 안에서 연다(apps/mobile/capacitor.config.ts allowNavigation).
 * 같은 주소로 보내면 휴대폰 브라우저가 아니라 앱 안에서 열려 또 인쇄가 안 된다. 그래서 allowNavigation 에 없는 하위 도메인을 쓴다.
 * - job24.co.kr DNS 는 Vercel 이고 *.job24.co.kr 이 이미 Vercel 을 가리킨다. Vercel 프로젝트 baroemp 의 Domains 에
 *   pdf.job24.co.kr 을 더하면 운영 사이트가 그대로 뜬다(더하기 전에는 Vercel 404).
 * - 이 주소에서는 /print/… 만 보이고 나머지 주소는 www 로 넘긴다(proxy.ts — 사이트 사본이 검색에 잡히지 않게).
 * - 옛 baroemp.vercel.app 은 12/9 확인 때 DEPLOYMENT_NOT_FOUND(프로젝트에서 빠짐)라 쓰지 않는다.
 */
export const PRINT_LINK_ORIGIN = "https://pdf.job24.co.kr";
export const PRINT_LINK_HOST = new URL(PRINT_LINK_ORIGIN).host;
