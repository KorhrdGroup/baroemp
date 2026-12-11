/*
  앱 일자리 지도 아래 흰 판을 오른쪽으로 밀어 뒤로 가기(12-11 요청). 지도 자체는 끌어 움직이는 곳이라 판에서만 받는다.
  화면 왼쪽 끝에서 시작한 밀기는 아이폰이 스스로 뒤로 보내므로(SceneDelegate allowsBackForwardNavigationGestures) 여기서 받지 않는다 — 받으면 두 번 뒤로 간다.
*/

/** 이 안쪽(px)에서 시작한 밀기는 아이폰 기본 뒤로 가기 몫 */
export const SWIPE_EDGE_PX = 30;

/** 가로로 미는 중인지 정하는 첫 움직임(px). 이보다 적게 움직이면 아직 모른다 */
export const SWIPE_DECIDE_PX = 10;

/** 첫 움직임이 오른쪽 가로 밀기인지(세로 스크롤 · 왼쪽 밀기는 아님) */
export function isHorizontalRightSwipe(dx: number, dy: number): boolean {
  return dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.5;
}

/** 손을 뗐을 때 뒤로 갈 만큼 밀었는지: 80px 이상 천천히, 또는 50px 이상 빠르게(0.3초 안). 세로로 많이 흔들렸으면 아님 */
export function isSwipeBack(dx: number, dy: number, ms: number): boolean {
  if (dx <= 0 || Math.abs(dy) > dx * 0.6) return false;
  return dx >= 80 || (dx >= 50 && ms <= 300);
}
