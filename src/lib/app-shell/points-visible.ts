import "server-only";
import { isAppRequest } from "./is-app";

/**
 * 교육포인트 화면(내 포인트 · 마이 카드 · 출석 · 적립 알림 · 진단 포인트 안내)을 보여 줄지.
 * 2026-12-02: 앱에서만 보인다. 앱 정식 출시 때 웹에도 켜려면 Vercel 환경변수 POINTS_ON_WEB=1 을 넣고 재배포한다.
 * (적립 자체는 웹 · 앱 구분 없이 서버에서 계속 된다 — 웹에서 한 진단 · 이력서 · 지원도 앱에서 보면 쌓여 있다.)
 */
export async function pointsVisible(): Promise<boolean> {
  if (process.env.POINTS_ON_WEB === "1") return true;
  return isAppRequest();
}
