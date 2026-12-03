import { DAY_MS, kstDate } from "@/lib/utils/kst-time";

/**
 * 통계 기간. 이번 기간 = 한국 자정 (days-1)일 전 ~ 지금, 비교 기간 = 바로 앞 같은 길이.
 * 지난 기간 대비 증감은 같은 DB 함수를 비교 기간으로 한 번 더 불러 구한다.
 */
export interface StatsPeriod {
  days: number;
  since: Date;
  until: Date;
  prevSince: Date;
  prevUntil: Date;
}

export function statsPeriod(days: number, now: Date = new Date()): StatsPeriod {
  const since = new Date(`${kstDate(new Date(now.getTime() - (days - 1) * DAY_MS).toISOString())}T00:00:00+09:00`);
  const length = now.getTime() - since.getTime();
  return { days, since, until: now, prevSince: new Date(since.getTime() - length), prevUntil: since };
}

export function rpcRange(since: Date, until: Date): { p_since: string; p_until: string } {
  return { p_since: since.toISOString(), p_until: until.toISOString() };
}
