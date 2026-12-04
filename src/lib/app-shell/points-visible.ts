import "server-only";

/**
 * 교육포인트 화면(내 교육포인트 · 마이 카드 · 출석 · 적립 알림 · 진단 포인트 안내)을 보여 줄지.
 * 2026-12-03: 웹 · 앱 모두 켠다(사용자 지시). 12-02 까지는 앱에서만 보였다.
 * 급히 웹 · 앱 모두 끄려면 Vercel 환경변수 POINTS_HIDDEN=1 을 넣고 재배포한다.
 * (예전 스위치 POINTS_ON_WEB 은 더 읽지 않는다 - 남아 있어도 영향 없음)
 * (적립 자체는 이 스위치와 상관없이 서버에서 계속 된다.)
 */
export async function pointsVisible(): Promise<boolean> {
  return process.env.POINTS_HIDDEN !== "1";
}
