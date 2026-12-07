import { daysLeft, deadlineLabel } from "@/features/jobs/job-card";
import { labelWorkType } from "@/lib/labels";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { getJobRepository } from "@/lib/repositories";
import { splitSalary } from "@/lib/salary";
import type { Job } from "@/types";
import { recommend } from "./categories";

/** 시안에 쓰는 동네. 실제 앱에서는 회원의 희망 지역(또는 위치)으로 바뀐다. */
export const CITY = "수원시";
export const DISTRICTS = ["영통구", "팔달구", "권선구", "장안구"];

export interface Row {
  id: string;
  title: string;
  company: string;
  district: string;
  salaryType: string;
  salary: string;
  deadline: string;
  urgent: boolean;
  /** 들어온 지 며칠(한국 날짜 기준). 0 = 오늘 */
  age: number;
  category: string | null;
  workType: string;
  beginner: boolean;
  /** 마감까지 남은 날. 상시채용은 맨 뒤로 가게 큰 수 */
  left: number;
  /** 근무시간 "09:00~12:00". 원문에서 시각을 못 읽으면 빈 값 */
  hours: string;
  /** 근무시간 거르기: 오전만 · 오후만 · 하루 종일 */
  band: "morning" | "afternoon" | "full" | null;
  /** 하루 4시간 이하 */
  short: boolean;
  /** "주5일" */
  days: string;
  /** 일하는 곳: "영통구 도청로". 좌표가 없어 거리(km)는 아직 못 낸다 */
  place: string;
  /** 공고 출처 */
  source: string;
  /** 집에서 거리(km). 좌표가 들어오기 전까지는 임시 자리(fakeSpot)에서 잰 값 */
  km: number;
  /** 지도에 꽂을 자리. 좌표가 들어오기 전까지는 구 안에 지어낸 임시 자리 */
  lat: number;
  lng: number;
  /** 공공 일자리. 정부 · 지자체 채용 데이터를 합치기 전까지는 기관 이름으로 임시 분류 */
  isPublic: boolean;
}

const PUBLIC_ORG = /(시청|구청|군청|도청|행정복지센터|주민센터|공단|복지관|교육청|보건소|도서관|의회|진흥원|시립|구립|도립|국립)/;

/**
 * 임시 자리: 공고 번호로 늘 같은 좌표를 만든다. 그 구의 가운데에서 반지름 안 어딘가. 거리(km)는 집(HOME)에서 그 자리까지.
 * 지도와 "집에서 약 ○km"가 서로 맞게 한 곳에서 만든다. 좌표가 들어오면 이 함수만 실제 좌표로 바꾸면 된다.
 */
export const HOME = { lat: 37.256, lng: 127.05 };
const TOWN_CENTER: Record<string, { lat: number; lng: number; r: number }> = {
  영통구: { lat: 37.258, lng: 127.056, r: 2.2 },
  팔달구: { lat: 37.28, lng: 127.018, r: 1.6 },
  권선구: { lat: 37.256, lng: 126.982, r: 2.2 },
  장안구: { lat: 37.301, lng: 127.01, r: 1.8 },
};
const KM_LAT = 111;
const KM_LNG = 88.4; // 북위 37도에서 경도 1도

export function fakeSpot(id: string, district: string): Pick<Row, "lat" | "lng" | "km"> {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const c = TOWN_CENTER[district] ?? TOWN_CENTER[DISTRICTS[0]];
  const r = c.r * Math.sqrt((h % 997) / 997);
  const a = (((h >>> 10) % 1000) / 1000) * 2 * Math.PI;
  const lat = c.lat + (r * Math.sin(a)) / KM_LAT;
  const lng = c.lng + (r * Math.cos(a)) / KM_LNG;
  const km = Math.hypot((lat - HOME.lat) * KM_LAT, (lng - HOME.lng) * KM_LNG);
  return { lat, lng, km: Math.max(0.2, Math.round(km * 10) / 10) };
}

/** 원문 근무시간에서 첫 시각 둘을 읽는다. "(오전) 9시 00분 ~ (오후) 6시 00분", "09:00 ~ 18:00" 두 꼴. */
function readHours(text?: string): Pick<Row, "hours" | "band" | "short"> {
  const none = { hours: "", band: null, short: false };
  if (!text) return none;
  const ko = [...text.matchAll(/\((오전|오후|정오)\)\s*(\d{1,2})시\s*(?:(\d{1,2})분)?/g)].map(([, ap, h, m]) => {
    const hour = Number(h) % 12 + (ap === "오후" ? 12 : 0) + (ap === "정오" ? 12 : 0);
    return hour * 60 + Number(m ?? 0);
  });
  const num = [...text.matchAll(/(\d{1,2}):(\d{2})/g)].map(([, h, m]) => Number(h) * 60 + Number(m));
  const [start, end] = ko.length >= 2 ? ko : num;
  if (start === undefined || end === undefined) return none;
  const fmt = (t: number) => `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  const overnight = end <= start;
  const length = (overnight ? end + 1440 : end) - start;
  return {
    hours: `${fmt(start)}~${overnight ? "다음 날 " : ""}${fmt(end)}`,
    band: overnight ? "full" : end <= 13 * 60 ? "morning" : start >= 12 * 60 ? "afternoon" : "full",
    short: length <= 4 * 60,
  };
}

const kstDay = (ms: number) => Math.floor((ms + 9 * 3600_000) / 86_400_000);

function toRow(job: Job): Row {
  const { typeLabel, amount } = splitSalary(job);
  const left = daysLeft(job);
  return {
    id: job.id,
    title: job.title,
    company: job.companyName,
    district: job.regionSigungu?.split(/\s+/)[1] ?? "",
    salaryType: typeLabel ?? "",
    // 원문에 종류가 이미 적힌 공고("월급 2,236,300원")는 앞의 종류를 빼서 "월급 월급"이 안 되게(12/3)
    salary: typeLabel && amount.startsWith(typeLabel) ? amount.slice(typeLabel.length).trim() : amount,
    deadline: deadlineLabel(left),
    urgent: left !== null && left >= 0 && left <= 7,
    age: kstDay(Date.now()) - kstDay(new Date(job.createdAt).getTime()),
    category: JOB_CATEGORY_GROUPS.find((g) => g.prefixes.some((p) => job.jobCategory.startsWith(p)))?.key ?? null,
    workType: job.workType ? labelWorkType(job.workType) : "",
    beginner: job.isBeginnerFriendly,
    left: left ?? 9999,
    ...readHours(job.workHours),
    days: job.workDays?.replace("근무", "") ?? "",
    place: [job.regionSigungu?.split(/\s+/)[1], job.address?.match(/구\s+(\S+?(?:로|길))/)?.[1]].filter(Boolean).join(" "),
    source: job.source === "public_job_board" ? "고용24" : "바로취업",
    ...fakeSpot(job.id, job.regionSigungu?.split(/\s+/)[1] ?? ""),
    isPublic: PUBLIC_ORG.test(job.companyName) && !/학원/.test(job.companyName),
  };
}

/** 한 번에 받는 수(저장소 한도 안). 건수를 화면에 적으므로 끝까지 이어 받는다. */
const CHUNK = 500;

async function search(patterns?: string[], page = 1): Promise<Job[]> {
  const { items } = await getJobRepository().search({
    activeOnly: true,
    region: "gyeonggi",
    regionSigungus: DISTRICTS.map((d) => `${CITY} ${d}`),
    jobCategoryPatterns: patterns,
    sort: "latest",
    page,
    pageSize: CHUNK,
    withTotal: false,
  });
  return items.length < CHUNK ? items : [...items, ...(await search(patterns, page + 1))];
}

const toRows = (jobs: Job[]) => jobs.map(toRow).sort((a, b) => a.age - b.age);

export const loadTownJobs = async () => toRows(await search());

/** 시안 공고 상세: 원문(Job)과 시안 한 줄(Row)을 같이. */
export async function loadJob(id: string): Promise<{ job: Job; row: Row } | null> {
  const job = await getJobRepository().findById(id);
  return job ? { job, row: toRow(job) } : null;
}
/** 시안 회원(김영희)의 희망 조건. 맞춤 공고와 A 상세의 "희망 조건과 맞춰 보기"가 쓴다. */
export const WISH = { district: DISTRICTS[0], category: "care_worker", km: 3 };

/** 맞춤 공고: 희망 지역 수원 · 희망 직종 요양보호사인 회원으로 본다. 첫 동네(영통구)를 앞에. 기획안대로 첫 화면은 5건. */
export async function loadMatchedJobs(): Promise<Row[]> {
  const rows = recommend(toRows(await search(["5501"])));
  return [...rows.filter((r) => r.district === DISTRICTS[0]), ...rows.filter((r) => r.district !== DISTRICTS[0])].slice(0, 5);
}

/** 이 공고 둘레의 다른 공고(일하는 곳끼리 가까운 순)와 같은 회사 공고 수. C 상세 아래에 쓴다. */
export async function loadNearby(row: Row, count = 4): Promise<{ near: Row[]; sameCompany: number }> {
  const rows = await loadTownJobs();
  const d = (r: Row) => ((r.lat - row.lat) * KM_LAT) ** 2 + ((r.lng - row.lng) * KM_LNG) ** 2;
  const near = rows.filter((r) => r.id !== row.id).sort((a, b) => d(a) - d(b)).slice(0, count);
  return { near, sameCompany: rows.filter((r) => r.company === row.company).length };
}

/** 가까운 순(임시 거리 기준). */
export function nearFirst(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => a.km - b.km);
}
