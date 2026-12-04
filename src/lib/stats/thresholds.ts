/**
 * 통계 화면의 기준 숫자. 기준을 바꿀 때는 이 파일만 고친다.
 * (화면 부품 · 계산 코드에 숫자를 직접 쓰지 않는다.)
 */
export const STATS_THRESHOLDS = {
  /** 비율의 바탕이 되는 사람이 이보다 적으면 회색 + "아직 사람이 적어요" */
  smallSample: 10,
  /** 다시 찾아온 비율 색: 이상이면 초록 / 이상이면 노랑 / 미만 빨강 */
  retentionGood: 50,
  retentionWarn: 30,
  /** 영업 정보 채움률 색 */
  fillGood: 60,
  fillWarn: 20,
  /** 상담이 '새 신청'으로 이 시간 넘게 남으면 빨강 */
  consultationWaitHours: 24,
  /** 이 일수 넘게 안 들어오면 "떠난 사람" */
  inactiveDays: 14,
  /** 활동이 이 분 넘게 끊기면 새 방문으로 본다 */
  visitGapMinutes: 30,
  /** 가입 주별 재방문 표에 보일 주 수 */
  retentionWeeks: 8,
  /** 자격증 공고 표가 이 일수 넘게 안 바뀌면 "준비 중" */
  certDemandStaleDays: 2,
} as const;
