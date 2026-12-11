/**
 * "첫 사용자" 테스트 계정(12-11 웹디 요청): fresh 로 시작하는 @baro.local 이메일.
 * 이 계정으로 이메일 로그인하면 매번 계정을 지우고 같은 이메일 · 비밀번호로 새로 만든다 →
 * 처음 가입한 사람과 똑같은 화면(필수 동의 → 온보딩 → 빈 마이페이지)을 몇 번이고 다시 볼 수 있다.
 * @baro.local 은 0104 트리거로 자동 테스트 계정(is_test)이라 통계 · 영업 리드에서 빠진다.
 * 예) fresh@baro.local, fresh2@baro.local, fresh.jiwoo@baro.local
 */
export function isFreshTestEmail(email: string): boolean {
  return /^fresh[a-z0-9._-]*@baro\.local$/.test(email.trim().toLowerCase());
}
