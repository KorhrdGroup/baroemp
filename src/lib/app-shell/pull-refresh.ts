/*
  앱 "위로 당겨서 새로고침"의 순수 계산(12/9 사용자 요청: "위로 쭉 땡기면 새로고침 되도록").
  화면 쪽은 features/app-ui/app-pull-refresh.tsx. 테스트: pull-refresh.test.ts (node --import tsx --test)

  - 손가락이 움직인 만큼 다 따라가지 않고 절반만 따라간다(당기는 느낌). 끝까지 당겨도 PULL_MAX 에서 멈춘다.
  - PULL_TRIGGER 이상 당겼다 놓으면 새로고침. 그보다 덜 당기면 제자리로 돌아간다.
  - 손가락이 옆으로 더 많이 갔으면(아이폰 밀어서 뒤로 가기 · 가로 목록) 당기기로 보지 않는다.
*/

/** 놓았을 때 새로고침이 되는 당김 거리(px, 표시가 내려온 거리) */
export const PULL_TRIGGER = 72;
/** 표시가 내려오는 가장 먼 거리(px) */
export const PULL_MAX = 112;
/** 손가락이 이만큼(px) 움직이기 전에는 당기기인지 정하지 않는다 */
export const PULL_DECIDE = 8;
/** 손가락 움직임 중 표시가 따라가는 비율 */
const PULL_RESIST = 0.5;

/** 손가락이 아래로 움직인 거리(dy) → 표시가 내려온 거리 */
export function pullDistance(dy: number): number {
  if (!(dy > 0)) return 0;
  return Math.min(PULL_MAX, dy * PULL_RESIST);
}

/** 손가락 움직임으로 당기기인지 정한다. 아직 모르면 null */
export function pullIntent(dx: number, dy: number): "pull" | "cancel" | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < PULL_DECIDE && ay < PULL_DECIDE) return null;
  // 옆으로 더 갔거나(밀어서 뒤로 가기 · 가로 목록) 위로 밀었으면(평소 스크롤) 당기기가 아니다
  if (ax >= ay || dy < 0) return "cancel";
  return "pull";
}

/** 놓았을 때 새로고침할지 */
export function pullReleased(distance: number): boolean {
  return distance >= PULL_TRIGGER;
}

/**
 * 당겨서 새로고침을 하지 않는 화면: 쓰던 내용이 있는 입력 화면.
 * 새로고침 요청이 실패하면(네트워크 끊김 · 새 배포 직후) Next 가 화면을 통째로 다시 열어, 저장 안 한 글 · 고른 답이 사라진다(12/9 Opus 리뷰).
 * 이력서 · 자소서 작성/편집, 직업 진단 문항(결과 화면은 된다), 상담 신청, 포인트 쓰기, 입사 지원, 사장님 공고 작성/편집 · 사업자 등록, 첫 프로필,
 * 내 정보 · 계정 고치기, 공고 신고, 가입 · 아이디/비밀번호 찾기(휴대폰 확인) · 로그인.
 */
const NO_PULL_PATHS =
  /^\/(?:resume\/(?:new|[^/]+\/edit)|cover-letter\/(?:new|[^/]+\/edit)|assessment(?:\/ai|\/(?!result\/)[^/]+)?|consulting|mypage\/points\/use|jobs\/[^/]+\/apply|employer\/(?:register|jobs\/(?:new|[^/]+\/edit))|onboarding(?:\/.*)?|mypage\/(?:account|profile)|jobs\/[^/]+\/report|signup(?:\/.*)?|find-id|find-password|login)\/?$/;

export function pullAllowedPath(pathname: string): boolean {
  return !NO_PULL_PATHS.test(pathname);
}
