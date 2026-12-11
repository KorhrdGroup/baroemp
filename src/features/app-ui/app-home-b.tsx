import { AppHome } from "./app-home";

/*
  앱 홈 B안 — A/B 테스트용 새 홈(lib/experiments/home-ab.ts). A안(AppHome, 확정안)은 그대로 둔다.
  12/11 피드백으로 B안에서 바꾼 것(AppHome 의 variant="b", 위쪽 줄은 app-top-bar):
  1. 맨 위에 대표 오리(다 자란 오리)를 크게 — app-home-hero.tsx
  2. 오늘의 추천 카드의 공고 두 줄을 빼고 제목과 "맞는 공고 모두 보기" 단추만
  3. 위쪽 줄의 검색(돋보기)을 빼고 글씨 작게 · 크게
  4. 가운데 "조건별로 둘러보기" 공고 묶음을 뺀다
*/
export function AppHomeB() {
  return <AppHome variant="b" />;
}
