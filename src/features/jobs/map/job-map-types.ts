import type { Region } from "@/types";

/**
 * 일자리 지도(/jobs/map)의 화면 · API · 서비스가 함께 쓰는 모양과 작은 계산.
 * 서버 전용 값을 담지 않아 화면(client)에서도 불러올 수 있다.
 */

/** 지도 조건. 일자리 목록 URL 과 같은 이름(keyword · category · beginner · closingSoon)을 쓴다. */
export interface JobMapFilter {
  keyword?: string;
  category?: string;
  beginner?: string;
  closingSoon?: string;
}

export interface JobMapJob {
  id: string;
  title: string;
  companyName: string;
  jobCategory: string | null;
  salaryType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryText: string | null;
  regionSigungu: string | null;
  address: string | null;
  applyDeadline: string | null;
  lat: number | null;
  lng: number | null;
  /** 지도 가운데에서 거리(m). 목록에서만 온다. */
  distanceM: number | null;
  /** 사장님 직접 공고의 사업자 id. 화면이 회원이 차단한 사장님의 공고를 뺄 때 쓴다(공용 정보라 응답 캐시에 둬도 된다). */
  employerBusinessId?: string | null;
}

/** 회원이 차단한 사업자의 공고 · 그 공고 하나뿐인 핀을 뺀다. 여러 공고가 묶인 핀은 건수를 그대로 둔다(DB 가 센 수). */
export function dropBlockedMapJobs<T extends { employerBusinessId?: string | null }>(jobs: T[], blocked: ReadonlySet<string>): T[] {
  if (blocked.size === 0) return jobs;
  return jobs.filter((j) => !j.employerBusinessId || !blocked.has(j.employerBusinessId));
}

export function dropBlockedMapGroups(groups: JobMapGroup[], blocked: ReadonlySet<string>): JobMapGroup[] {
  if (blocked.size === 0) return groups;
  return groups.filter((g) => !(g.count === 1 && g.job?.employerBusinessId && blocked.has(g.job.employerBusinessId)));
}

export interface JobMapGroup {
  lat: number;
  lng: number;
  count: number;
  /** 칸에 공고가 하나뿐이면 그 공고(핀에 급여를 적는다). */
  job: JobMapJob | null;
}

const UNIT: Record<string, string> = { hourly: "시급", daily: "일급", monthly: "월급", annual: "연봉" };

/**
 * 핀 말풍선의 급여 [종류, 금액]: ["월급", "250만원"], ["시급", "10,320원"]. 금액을 모르면 null(말풍선 없이 핀만).
 * 아래 금액(salary_min)으로 적는다 — 상한은 0(미기재)인 공고가 많다.
 */
export function pinPay(job: Pick<JobMapJob, "salaryType" | "salaryMin" | "salaryMax">): [string, string] | null {
  const unit = job.salaryType ? UNIT[job.salaryType] : undefined;
  const v = job.salaryMin && job.salaryMin > 0 ? job.salaryMin : job.salaryMax && job.salaryMax > 0 ? job.salaryMax : null;
  if (!unit || !v) return null;
  if (job.salaryType === "hourly") return [unit, `${Math.round(v).toLocaleString("ko-KR")}원`];
  const man = v / 10000;
  // 일급은 만 원 아래 자리가 의미 있어(12.5만원) 소수 한 자리까지.
  const shown = job.salaryType === "daily" && man < 100 ? Math.round(man * 10) / 10 : Math.round(man);
  return [unit, `${shown.toLocaleString("ko-KR")}만원`];
}

/** "350m" · "1.2km" · "12km" */
export function formatDistance(m: number | null | undefined): string | null {
  if (m === null || m === undefined || !Number.isFinite(m)) return null;
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)}m`;
  if (m < 10000) return `${(m / 1000).toFixed(1)}km`;
  return `${Math.round(m / 1000)}km`;
}

/**
 * 시 · 도 가운데와 처음 보일 카카오맵 배율(level, 1 = 가장 가까이 · 14 = 가장 멀리).
 * 특별 · 광역시는 시청 근처, 도는 도 한가운데쯤.
 */
export const REGION_CENTERS: Record<Region, { lat: number; lng: number; level: number }> = {
  seoul: { lat: 37.5665, lng: 126.978, level: 8 },
  gyeonggi: { lat: 37.41, lng: 127.25, level: 10 },
  incheon: { lat: 37.4563, lng: 126.7052, level: 8 },
  gangwon: { lat: 37.75, lng: 128.2, level: 11 },
  chungbuk: { lat: 36.8, lng: 127.7, level: 10 },
  chungnam: { lat: 36.55, lng: 126.85, level: 10 },
  daejeon: { lat: 36.3504, lng: 127.3845, level: 8 },
  sejong: { lat: 36.48, lng: 127.289, level: 8 },
  jeonbuk: { lat: 35.72, lng: 127.15, level: 10 },
  jeonnam: { lat: 34.9, lng: 126.95, level: 11 },
  gwangju: { lat: 35.1595, lng: 126.8526, level: 8 },
  gyeongbuk: { lat: 36.35, lng: 128.75, level: 11 },
  gyeongnam: { lat: 35.3, lng: 128.25, level: 10 },
  daegu: { lat: 35.8714, lng: 128.6014, level: 8 },
  ulsan: { lat: 35.5384, lng: 129.3114, level: 8 },
  busan: { lat: 35.1796, lng: 129.0756, level: 8 },
  jeju: { lat: 33.4, lng: 126.55, level: 10 },
};

/** 아무 단서가 없을 때(비로그인 · 위치 거부): 서울시청 근처, 구 몇 개가 보이는 배율. */
export const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978, level: 7 };

/**
 * 묶음 칸 크기(도). 화면에서 핀 하나가 차지하는 폭(px, "99건" 동그라미가 겹치지 않을 만큼)을 경도로 바꾼다.
 * 지도 폭 widthPx 에 경도 spanLng 가 보이면 1px = spanLng / widthPx 도.
 */
export function cellSize(spanLng: number, widthPx: number, pinPx = 88): number {
  if (!(spanLng > 0) || !(widthPx > 0)) return 0.01;
  return Math.max(0.00005, (spanLng / widthPx) * pinPx);
}
