import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { splitSalary } from "@/lib/salary";
import { MAP_LIST_DB_PAGE, mergeById, morePages, postedAgeText } from "@/lib/app-shell/app-job-map-view";
import { getJobMapList, type Bbox } from "@/services/job-map.service";
import { pinPay, type JobMapFilter } from "@/features/jobs/map/job-map-types";
import type { SalaryType } from "@/types";
import { readWorkDays, readWorkHours } from "./app-home-rows";

/*
  앱 일자리 지도(app-job-map.tsx)의 아래 판 · 화면 거르기에 쓰는 공고 읽기. 웹 지도와 같은 DB 함수(job_map_list, services/job-map.service)로
  보이는 네모 안 공고를 가운데에서 가까운 순으로 받고, 지도 함수에 없는 근무 요일 · 시간 · 들어온 날만 공고 표에서 한 번 더 읽는다(읽기만).
  화면에는 줄 하나에 쓰는 값만 넘긴다. 화면은 GET /api/jobs/map/app(route.ts)으로 부른다.
  DB 함수 job_map_list 는 한 번에 50건까지만 준다(0112_job_map.sql) — 그보다 많이 원하면 50건씩 나눠 받아 이어 붙인다(DB 는 그대로).
*/

/** 아래 판 공고 줄 · 핀 하나에 쓰는 값(확정안 Row 중 실제로 있는 것만. 집에서의 거리 km 는 집 위치가 없어 뺀다) */
export interface AppMapJob {
  id: string;
  title: string;
  company: string;
  /** 워크넷 6자리 직종 코드(핀 그림) */
  category: string | null;
  /** 시·군·구 "수원시 영통구"(확정안 district — 줄에는 끝 이름 "영통구"만 적는다) */
  district: string;
  lat: number;
  lng: number;
  typeLabel?: string;
  amount: string;
  /** 핀 말풍선 [종류, 금액]. 금액을 모르면 null */
  pay: [string, string] | null;
  /** "주5일" */
  days: string;
  /** "09:00~18:00"(못 읽으면 "") */
  hours: string;
  /** "오늘" · "어제" · "3일 전" */
  age: string;
  /** 사장님 직접 공고의 사업자 id — 화면이 회원이 차단한 사장님의 공고를 뺀다 */
  employerBusinessId?: string | null;
}

/** 한 번에 받는 공고 수 상한(화면 거르기 때 가까운 순 이만큼에서 고른다) */
export const APP_MAP_MAX_LIMIT = 300;
/** 이보다 뒤 쪽은 받지 않는다(빈 목록). 웹 지도 /api/jobs/map 의 offset 상한과 같다 */
export const APP_MAP_MAX_OFFSET = 1000;
/** in() 한 번에 넣는 번호 수(주소 길이 한도 안으로) */
const ID_CHUNK = 100;

type TimeRow = { id: string; work_days: string | null; work_hours: string | null; posted_at: string | null; created_at: string | null };

async function readTimes(ids: string[]): Promise<Map<string, TimeRow>> {
  const client = createAdminSupabaseClient();
  const out = new Map<string, TimeRow>();
  if (!client || ids.length === 0) return out;
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const results = await Promise.all(
    chunks.map((chunk) => client.from("jobs").select("id, work_days, work_hours, posted_at, created_at").in("id", chunk)),
  );
  for (const { data, error } of results) {
    // 근무시간을 못 읽어도 공고 줄은 보인다(시간 줄만 빈다)
    if (error) {
      console.error("[app-job-map] 근무시간 읽기 실패", error.message);
      continue;
    }
    for (const row of (data ?? []) as TimeRow[]) out.set(String(row.id), row);
  }
  return out;
}

export async function loadAppMapJobs(q: {
  filter: JobMapFilter;
  bbox: Bbox;
  center: { lng: number; lat: number };
  limit: number;
  offset: number;
}): Promise<{ jobs: AppMapJob[]; total: number }> {
  const limit = Math.max(1, Math.min(Math.floor(q.limit), APP_MAP_MAX_LIMIT));
  const offset = Math.max(0, Math.floor(q.offset));
  if (offset > APP_MAP_MAX_OFFSET) return { jobs: [], total: 0 };
  // 첫 쪽(50건까지)으로 네모 안 전체 건수를 알고, 모자라면 나머지 쪽을 한꺼번에 받는다. 가까운 순(거리 · id)이라 이어 붙여도 순서가 같다
  const first = await getJobMapList(q.filter, q.bbox, q.center, Math.min(limit, MAP_LIST_DB_PAGE), offset);
  const rest = await Promise.all(
    morePages(limit, offset, first.jobs.length, first.total).map((p) => getJobMapList(q.filter, q.bbox, q.center, p.size, offset + p.at)),
  );
  const jobs = mergeById(first.jobs, ...rest.map((r) => r.jobs)).slice(0, limit);
  const total = first.total;
  const times = await readTimes(jobs.map((j) => j.id));
  return {
    total,
    jobs: jobs
      .filter((j) => j.lat !== null && j.lng !== null)
      .map((j) => {
        const t = times.get(j.id);
        const salary = splitSalary({ salaryType: (j.salaryType ?? undefined) as SalaryType | undefined, salaryText: j.salaryText ?? undefined });
        return {
          id: j.id,
          title: j.title,
          company: j.companyName,
          category: j.jobCategory,
          district: j.regionSigungu?.trim().replace(/\s+/g, " ") ?? "",
          lat: j.lat as number,
          lng: j.lng as number,
          typeLabel: salary.typeLabel,
          amount: salary.amount,
          pay: pinPay(j),
          days: readWorkDays(t?.work_days),
          hours: readWorkHours(t?.work_hours),
          age: postedAgeText(t?.posted_at ?? t?.created_at),
          employerBusinessId: j.employerBusinessId ?? null,
        };
      }),
  };
}
