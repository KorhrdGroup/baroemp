import { AppHome } from "./app-home";

/*
  앱 홈 B안 — A/B 테스트용 새 홈(lib/experiments/home-ab.ts). A안(AppHome, 확정안)은 그대로 둔다.
  12/11 피드백으로 B안에서 바꾼 것(AppHome 의 variant="b", 위쪽 줄은 app-top-bar):
  1. 다음 할 일 카드를 오늘의 추천 위로(12/14). 맨 위 오리 카드는 로그인 전에만 두고(app-home-hero.tsx), 대신 가입 카드의 알 칸을 뺀다
  2. 오늘의 추천은 출석과 한 카드 안의 한 줄로("맞는 공고 N건 보기", 12/14)
  3. 위쪽 줄의 검색(돋보기)을 빼고 글씨 작게 · 크게
  4. 가운데 "조건별로 둘러보기" 공고 묶음을 뺀다
*/
export function AppHomeB() {
  return <AppHome variant="b" />;
}
