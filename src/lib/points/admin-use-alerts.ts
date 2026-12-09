/*
  관리자 > 포인트 관리 > 사용 신청 위의 경고(12/9 점검 1차 수정).
  사용 신청은 처리(사용 처리 · 취소) 전까지 회원 포인트를 잠근다(DB 0115). 30일 자동 환원은 아직 없어서,
  오래 묵은 신청을 관리자가 놓치면 포인트가 계속 잠긴다 → "처리 안 된 지 N일 넘은 신청 K건"을 위에 띄운다.
  순수 계산만 둔다(admin-use-alerts.test.ts).
*/

/** 경고 기준(일). 큰 기준부터 본다. */
export const STALE_USE_REQUEST_DAYS = [30, 7] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface StaleUseRequestAlert {
  days: number;
  count: number;
}

/**
 * 처리 전 신청의 신청 시각들에서, 기준일마다 그보다 오래된 건수를 센다(0건인 기준은 뺀다).
 * 30일 넘은 건은 7일 넘은 건에도 들어간다 — 화면은 큰 기준(더 급한 것)을 앞에 적는다.
 */
export function staleUseRequestAlerts(
  createdAts: string[],
  now: number,
  thresholds: readonly number[] = STALE_USE_REQUEST_DAYS,
): StaleUseRequestAlert[] {
  const ages = createdAts.map((iso) => now - Date.parse(iso)).filter((ms) => Number.isFinite(ms));
  return [...thresholds]
    .sort((a, b) => b - a)
    .map((days) => ({ days, count: ages.filter((ms) => ms > days * DAY_MS).length }))
    .filter((a) => a.count > 0);
}

/** 경고 문장. 없으면 null. 예: "처리 안 된 지 30일 넘은 사용 신청 1건 · 7일 넘은 신청 3건" */
export function staleUseRequestSentence(alerts: StaleUseRequestAlert[]): string | null {
  if (alerts.length === 0) return null;
  return alerts
    .map((a, i) => (i === 0 ? `처리 안 된 지 ${a.days}일 넘은 사용 신청 ${a.count.toLocaleString("ko-KR")}건` : `${a.days}일 넘은 신청 ${a.count.toLocaleString("ko-KR")}건`))
    .join(" · ");
}
