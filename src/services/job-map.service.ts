import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { parseJobCategories, toJobCategoryPatterns } from "@/lib/jobs/job-category-groups";
import type { JobMapFilter, JobMapGroup, JobMapJob } from "@/features/jobs/map/job-map-types";

/**
 * 일자리 지도 조회(DB 0112). 화면(/jobs/map) → API(/api/jobs/map) → 이 서비스 → DB 함수 순.
 * 지도에 보이는 네모 안 공고를 칸 묶음(groups)과 가까운 순 목록(list)으로 준다.
 * 지역은 보이는 네모가 대신하므로 거르지 않는다. 나머지 조건은 일자리 목록과 같은 뜻이다.
 */

export interface Bbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

/** 한국 둘레(조금 넉넉히). 이 밖은 공고가 없으니 잘라서 묻는다. */
const KOREA: Bbox = { minLng: 123.5, minLat: 32.5, maxLng: 132.5, maxLat: 39.5 };

export function clampBbox(b: Bbox): Bbox | null {
  const out = {
    minLng: Math.max(KOREA.minLng, Math.min(b.minLng, b.maxLng)),
    maxLng: Math.min(KOREA.maxLng, Math.max(b.minLng, b.maxLng)),
    minLat: Math.max(KOREA.minLat, Math.min(b.minLat, b.maxLat)),
    maxLat: Math.min(KOREA.maxLat, Math.max(b.minLat, b.maxLat)),
  };
  return out.minLng < out.maxLng && out.minLat < out.maxLat ? out : null;
}

/** URL 조건(일자리 목록과 같은 이름) → DB 함수의 p_filter. */
export function toMapFilterParam(f: JobMapFilter) {
  const categories = parseJobCategories(f.category);
  return {
    keyword: f.keyword?.trim() || null,
    category_prefixes: categories.length > 0 ? toJobCategoryPatterns(categories) : [],
    beginner_only: f.beginner === "1",
    closing_within_days: f.closingSoon === "1" ? 7 : null,
  };
}

function admin() {
  const client = createAdminSupabaseClient();
  if (!client) throw new Error("관리자 DB 연결이 없습니다.");
  return client;
}

type RawJob = {
  id: string;
  title: string | null;
  company_name: string | null;
  job_category: string | null;
  salary_type: string | null;
  salary_min: number | string | null;
  salary_max: number | string | null;
  salary_text: string | null;
  work_type?: string | null;
  region_sigungu?: string | null;
  address?: string | null;
  apply_deadline?: string | null;
  lat?: number | null;
  lng?: number | null;
};

const num = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));

function toJob(r: RawJob, distanceM?: number | null): JobMapJob {
  return {
    id: String(r.id),
    title: r.title ?? "",
    companyName: r.company_name ?? "",
    jobCategory: r.job_category ?? null,
    salaryType: r.salary_type ?? null,
    salaryMin: num(r.salary_min),
    salaryMax: num(r.salary_max),
    salaryText: r.salary_text ?? null,
    regionSigungu: r.region_sigungu ?? null,
    address: r.address ?? null,
    applyDeadline: r.apply_deadline ?? null,
    lat: r.lat ?? null,
    lng: r.lng ?? null,
    distanceM: distanceM ?? null,
  };
}

/** 네모를 cell(도) 칸으로 나눈 묶음. 공고 하나뿐인 칸은 그 공고(job)도 같이 온다. */
export async function getJobMapGroups(filter: JobMapFilter, bbox: Bbox, cell: number): Promise<JobMapGroup[]> {
  const { data, error } = await admin().rpc("job_map_groups", {
    p_filter: toMapFilterParam(filter),
    p_min_lng: bbox.minLng,
    p_min_lat: bbox.minLat,
    p_max_lng: bbox.maxLng,
    p_max_lat: bbox.maxLat,
    p_cell: cell,
  });
  if (error) throw new Error(`지도 묶음 조회 실패: ${error.message}`);
  return ((data ?? []) as { lat: number; lng: number; cnt: number; job: RawJob | null }[]).map((g) => ({
    lat: g.lat,
    lng: g.lng,
    count: g.cnt,
    job: g.job ? toJob(g.job) : null,
  }));
}

/** 네모 안 공고를 center 에서 가까운 순으로. total 은 네모 안 전체 건수. */
export async function getJobMapList(
  filter: JobMapFilter,
  bbox: Bbox,
  center: { lng: number; lat: number },
  limit: number,
  offset: number,
): Promise<{ jobs: JobMapJob[]; total: number }> {
  const { data, error } = await admin().rpc("job_map_list", {
    p_filter: toMapFilterParam(filter),
    p_min_lng: bbox.minLng,
    p_min_lat: bbox.minLat,
    p_max_lng: bbox.maxLng,
    p_max_lat: bbox.maxLat,
    p_center_lng: center.lng,
    p_center_lat: center.lat,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new Error(`지도 목록 조회 실패: ${error.message}`);
  const rows = (data ?? []) as { job: RawJob; distance_m: number | null; total_count: number | string }[];
  return {
    jobs: rows.map((r) => toJob(r.job, r.distance_m)),
    // 이 쪽이 비었으면(뒤쪽 페이지) 건수를 알 수 없다 — 부르는 쪽이 앞서 받은 값을 쓴다.
    total: rows.length > 0 ? Number(rows[0].total_count) : 0,
  };
}
