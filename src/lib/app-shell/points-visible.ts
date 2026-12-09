import "server-only";
import { isAppRequest } from "./is-app";

/**
 * 교육포인트 화면(내 교육포인트 · 마이 카드 · 출석 · 적립 알림 · 진단 포인트 안내)을 보여 줄지.
 * 2026-12-10: 다시 앱에서만 보인다(사용자 지시 "웹에 교육포인트 숨겨놔줘"). 12-03 ~ 12-09 에는 웹 · 앱 모두 보였다.
 * - 웹에도 다시 켜려면 Vercel 환경변수 POINTS_WEB_VISIBLE=1 을 넣고 재배포한다.
 *   (12-02 때 쓰던 POINTS_ON_WEB 은 Vercel 에 남아 있을 수 있어 일부러 읽지 않는다)
 * - 급히 웹 · 앱 모두 끄려면 POINTS_HIDDEN=1.
 * (적립 자체는 이 스위치와 상관없이 서버에서 계속 된다 — 웹에서 한 진단 · 이력서 · 지원도 앱에서 보면 쌓여 있다.)
 */
export async function pointsVisible(): Promise<boolean> {
  if (process.env.POINTS_HIDDEN === "1") return false;
  if (process.env.POINTS_WEB_VISIBLE === "1") return true;
  return isAppRequest();
}
