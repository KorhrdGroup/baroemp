import type { Job, JobInput, JobMatchSignal, JobSearchFilter, JobSearchResult } from "@/types";
import type { JobRepository, MarketSampleParams } from "../job-repository";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { throwDataSourceError } from "@/lib/data/errors";
import { unwrapList, unwrapMaybe } from "./query-helpers";
import { deactivateStaleInBatches, type StaleJobStore } from "./job-stale-deactivation";

function mapRow(row: Record<string, unknown>): Job {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    companyName: String(row.company_name ?? ""),
    businessRegistrationNumber: (row.business_registration_number as string | null) ?? undefined,
    industryName: (row.industry_name as string | null) ?? undefined,
    jobCategory: String(row.job_category ?? "other"),
    occupationCode: (row.occupation_code as string | null) ?? undefined,
    occupationName: (row.occupation_name as string | null) ?? undefined,
    employmentDestinationId: (row.employment_destination_id as string | null) ?? undefined,
    region: (row.region as Job["region"]) ?? "seoul",
    regionSigungu: (row.region_sigungu as string | null) ?? undefined,
    locationDetail: (row.location_detail as string | null) ?? undefined,
    address: (row.address as string | null) ?? undefined,
    addressDetail: (row.address_detail as string | null) ?? undefined,
    zipCode: (row.zip_code as string | null) ?? undefined,
    // 좌표는 읽기만(앱 공고 상세 작은 지도). 저장(toRow)은 동기화 · 지오코딩 쪽이 따로 한다
    lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : undefined,
    lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : undefined,
    workType: (row.work_type as Job["workType"]) ?? "full_time",
    employmentTypeCode: (row.employment_type_code as string | null) ?? undefined,
    salaryType: (row.salary_type as Job["salaryType"]) ?? undefined,
    salaryMin: row.salary_min !== null && row.salary_min !== undefined ? Number(row.salary_min) : undefined,
    salaryMax: row.salary_max !== null && row.salary_max !== undefined ? Number(row.salary_max) : undefined,
    salaryText: (row.salary_text as string | null) ?? undefined,
    isBeginnerFriendly: Boolean(row.is_beginner_friendly),
    careerRequirement: (row.career_requirement as Job["careerRequirement"]) ?? undefined,
    educationRequirement: (row.education_requirement as string | null) ?? undefined,
    recommendedAgeGroups: (row.recommended_age_groups as Job["recommendedAgeGroups"]) ?? undefined,
    preferentialCodes: (row.preferential_codes as string[]) ?? [],
    workHours: (row.work_hours as string | null) ?? undefined,
    workDays: (row.work_days as string | null) ?? undefined,
    preferredQualifications: (row.preferred_qualifications as string[]) ?? [],
    qualificationRequirements: (row.qualification_requirements as string | null) ?? undefined,
    tags: (row.tags as Job["tags"]) ?? [],
    description: String(row.description ?? ""),
    requirements: (row.requirements as string | null) ?? undefined,
    benefits: (row.benefits as string | null) ?? undefined,
    midlifeRecommendationScore:
      row.midlife_recommendation_score !== null && row.midlife_recommendation_score !== undefined
        ? Number(row.midlife_recommendation_score)
        : undefined,
    postedAt: (row.posted_at as string | null) ?? undefined,
    applyDeadline: (row.apply_deadline as string | null) ?? undefined,
    status: (row.status as Job["status"]) ?? "draft",
    isActive: row.is_active !== false,
    closedAt: (row.closed_at as string | null) ?? undefined,
    source: (row.source as Job["source"]) ?? undefined,
    sourceUrl: (row.apply_url as string | null) ?? undefined,
    mobileSourceUrl: (row.mobile_source_url as string | null) ?? undefined,
    externalSource: (row.external_source as string | null) ?? undefined,
    externalId: (row.external_id as string | null) ?? undefined,
    ownerUserId: (row.owner_user_id as string | null) ?? undefined,
    contactName: (row.contact_name as string | null) ?? undefined,
    employerBusinessId: (row.employer_business_id as string | null) ?? undefined,
    hiddenReason: (row.hidden_reason as string | null) ?? undefined,
    moderationFlags: Array.isArray(row.moderation_flags) ? (row.moderation_flags as string[]) : undefined,
    moderationApprovedFlags: Array.isArray(row.moderation_approved_flags) ? (row.moderation_approved_flags as string[]) : undefined,
    rawPayload: (row.raw_payload as Record<string, unknown> | null) ?? undefined,
    fetchedAt: (row.fetched_at as string | null) ?? undefined,
    sourceUpdatedAt: (row.source_updated_at as string | null) ?? undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toRow(input: Partial<JobInput>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (input.title !== undefined) row.title = input.title;
  if (input.companyName !== undefined) row.company_name = input.companyName;
  if (input.businessRegistrationNumber !== undefined) row.business_registration_number = input.businessRegistrationNumber;
  if (input.industryName !== undefined) row.industry_name = input.industryName;
  if (input.jobCategory !== undefined) row.job_category = input.jobCategory;
  if (input.occupationCode !== undefined) row.occupation_code = input.occupationCode;
  if (input.occupationName !== undefined) row.occupation_name = input.occupationName;
  if (input.employmentDestinationId !== undefined) row.employment_destination_id = input.employmentDestinationId;
  if (input.region !== undefined) row.region = input.region;
  if (input.regionSigungu !== undefined) row.region_sigungu = input.regionSigungu;
  if (input.locationDetail !== undefined) row.location_detail = input.locationDetail;
  if (input.address !== undefined) row.address = input.address;
  if (input.zipCode !== undefined) row.zip_code = input.zipCode;
  if (input.workType !== undefined) row.work_type = input.workType;
  if (input.employmentTypeCode !== undefined) row.employment_type_code = input.employmentTypeCode;
  if (input.salaryType !== undefined) row.salary_type = input.salaryType;
  if (input.salaryMin !== undefined) row.salary_min = input.salaryMin;
  if (input.salaryMax !== undefined) row.salary_max = input.salaryMax;
  if (input.salaryText !== undefined) row.salary_text = input.salaryText;
  if (input.isBeginnerFriendly !== undefined) row.is_beginner_friendly = input.isBeginnerFriendly;
  if (input.careerRequirement !== undefined) row.career_requirement = input.careerRequirement;
  if (input.educationRequirement !== undefined) row.education_requirement = input.educationRequirement;
  if (input.recommendedAgeGroups !== undefined) row.recommended_age_groups = input.recommendedAgeGroups;
  if (input.preferentialCodes !== undefined) row.preferential_codes = input.preferentialCodes;
  if (input.workHours !== undefined) row.work_hours = input.workHours;
  if (input.workDays !== undefined) row.work_days = input.workDays;
  if (input.preferredQualifications !== undefined) row.preferred_qualifications = input.preferredQualifications;
  if (input.qualificationRequirements !== undefined) row.qualification_requirements = input.qualificationRequirements;
  if (input.tags !== undefined) row.tags = input.tags;
  if (input.description !== undefined) row.description = input.description;
  if (input.requirements !== undefined) row.requirements = input.requirements;
  if (input.benefits !== undefined) row.benefits = input.benefits;
  if (input.midlifeRecommendationScore !== undefined) row.midlife_recommendation_score = input.midlifeRecommendationScore;
  if (input.postedAt !== undefined) row.posted_at = input.postedAt;
  if (input.applyDeadline !== undefined) row.apply_deadline = input.applyDeadline;
  if (input.status !== undefined) row.status = input.status;
  if (input.isActive !== undefined) row.is_active = input.isActive;
  if (input.closedAt !== undefined) row.closed_at = input.closedAt;
  if (input.source !== undefined) row.source = input.source;
  if (input.sourceUrl !== undefined) row.apply_url = input.sourceUrl;
  if (input.mobileSourceUrl !== undefined) row.mobile_source_url = input.mobileSourceUrl;
  if (input.externalSource !== undefined) row.external_source = input.externalSource;
  if (input.externalId !== undefined) row.external_id = input.externalId;
  if (input.rawPayload !== undefined) row.raw_payload = input.rawPayload;
  if (input.fetchedAt !== undefined) row.fetched_at = input.fetchedAt;
  if (input.sourceUpdatedAt !== undefined) row.source_updated_at = input.sourceUpdatedAt;
  return row;
}

/**
 * 한국 날짜로 오늘 0시(UTC ISO 문자열).
 * 마감일은 날짜만 와서 UTC 자정으로 들어 있다. 이 시각과 견주면 마감일 당일 공고가 하루 종일 남는다.
 */
function startOfTodayKst(): string {
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  const kstNow = new Date(Date.now() + KST_OFFSET_MS);
  return new Date(Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate()) - KST_OFFSET_MS).toISOString();
}

// Supabase-js의 PostgrestFilterBuilder 제네릭 체이닝 타입은 매우 장황하므로,
// 필터 적용 헬퍼는 any로 받고 호출부에서 반환 타입을 다시 좁혀서 사용한다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applySearchFilters(query: any, filter: JobSearchFilter) {
  let q = query;
  if (filter.activeOnly !== false) {
    q = q.eq("is_active", true).eq("status", "published");
    /* 마감일이 지난 공고는 활성이어도 뺀다 - 검색 함수(0077)와 같은 기준. 마감일 당일은 한국 날짜로 하루 종일 보인다. */
    q = q.or(`apply_deadline.is.null,apply_deadline.gte.${startOfTodayKst()}`);
  }
  /* 직종은 코드 앞자리로 훑는다. 여러 개면 그중 하나라도 걸리면 된다. */
  if (filter.jobCategoryPatterns && filter.jobCategoryPatterns.length > 0) {
    q = q.or(filter.jobCategoryPatterns.map((p) => `job_category.like.${p}*`).join(","));
  } else if (filter.jobCategory) {
    q = q.eq("job_category", filter.jobCategory);
  }
  if (filter.occupationCode) q = q.eq("occupation_code", filter.occupationCode);
  if (filter.employmentDestinationId) q = q.eq("employment_destination_id", filter.employmentDestinationId);
  if (filter.region) q = q.eq("region", filter.region);
  if (filter.regionSigungus && filter.regionSigungus.length > 0) {
    q = q.in("region_sigungu", filter.regionSigungus);
  } else if (filter.regionSigungu) {
    q = q.eq("region_sigungu", filter.regionSigungu);
  }
  if (filter.workType) q = q.eq("work_type", filter.workType);
  if (filter.employmentTypeCode) q = q.eq("employment_type_code", filter.employmentTypeCode);
  if (filter.careerRequirement) q = q.eq("career_requirement", filter.careerRequirement);
  if (filter.isBeginnerFriendly !== undefined) q = q.eq("is_beginner_friendly", filter.isBeginnerFriendly);
  if (filter.salaryMin !== undefined) q = q.gte("salary_max", filter.salaryMin);
  if (filter.salaryMax !== undefined) q = q.lte("salary_min", filter.salaryMax);
  if (filter.salaryType) q = q.eq("salary_type", filter.salaryType);
  if (filter.salaryAtLeast !== undefined) {
    q = q.or(`salary_min.gte.${filter.salaryAtLeast},salary_max.gte.${filter.salaryAtLeast}`);
  }
  if (filter.closingWithinDays !== undefined) {
    const until = new Date(Date.now() + filter.closingWithinDays * 24 * 60 * 60 * 1000).toISOString();
    q = q.not("apply_deadline", "is", null).gte("apply_deadline", new Date().toISOString()).lte("apply_deadline", until);
  }
  if (filter.preferentialCodes && filter.preferentialCodes.length > 0) {
    q = q.overlaps("preferential_codes", filter.preferentialCodes);
  }
  if (filter.tags && filter.tags.length > 0) {
    q = q.overlaps("tags", filter.tags);
  }
  if (filter.externalSource) q = q.eq("external_source", filter.externalSource);
  if (filter.keyword) {
    const kw = filter.keyword.trim();
    if (kw) q = q.or(`title.ilike.%${kw}%,company_name.ilike.%${kw}%,description.ilike.%${kw}%`);
  }
  return q;
}

/** search_jobs_scored 의 p_profile 모양 (0068 마이그레이션 머리말 참고). */
function toProfileParam(signal: JobMatchSignal) {
  return {
    desired_prefixes: signal.desiredCategoryPrefixes,
    region: signal.region ?? null,
    salary_min: signal.desiredSalaryMin ?? null,
    salary_max: signal.desiredSalaryMax ?? null,
    work_types: signal.desiredWorkTypes,
    career_open: signal.isCareerOpen,
    can_drive: signal.canDrive,
    interest_tags: signal.interestTags,
    midlife_age: signal.isMidlifeAge,
    held_qualifications: signal.heldQualifications,
  };
}

/**
 * DB 함수(search_jobs_scored·search_jobs_keyword)는 /jobs 검색바가 쓰는 조건만 안다.
 * 그 밖의 조건(직종 eq·고용형태·급여 범위·태그 등)이 오면 예전 조회로 물러나야 한다.
 * 조용히 조건을 빠뜨리는 것보다, 느리더라도 결과가 틀리지 않는 쪽을 택한다.
 */
function hasFiltersOutsideRpc(filter: JobSearchFilter): boolean {
  return (
    filter.jobCategory !== undefined ||
    filter.occupationCode !== undefined ||
    filter.employmentDestinationId !== undefined ||
    filter.regionSigungu !== undefined ||
    filter.workType !== undefined ||
    filter.employmentTypeCode !== undefined ||
    filter.careerRequirement !== undefined ||
    filter.isBeginnerFriendly === false ||
    filter.salaryMin !== undefined ||
    filter.salaryMax !== undefined ||
    filter.salaryType !== undefined ||
    filter.salaryAtLeast !== undefined ||
    (filter.preferentialCodes?.length ?? 0) > 0 ||
    (filter.tags?.length ?? 0) > 0 ||
    Boolean(filter.externalSource)
  );
}

/** search_jobs_scored·search_jobs_keyword 의 p_filter 모양. */
function toFilterParam(filter: JobSearchFilter) {
  return {
    active_only: filter.activeOnly !== false,
    region: filter.region ?? null,
    sigungus: filter.regionSigungus ?? [],
    category_prefixes: filter.jobCategoryPatterns ?? [],
    beginner_only: filter.isBeginnerFriendly === true,
    closing_within_days: filter.closingWithinDays ?? null,
    keyword: filter.keyword?.trim() || null,
  };
}

/** count(*) over () 는 bigint 라 PostgREST 가 문자열로 줄 수 있다. */
function row0Total(row: { total_count: number | string }): number {
  return Number(row.total_count);
}

export function createSupabaseJobRepository(): JobRepository | null {
  const client = createAdminSupabaseClient();
  if (!client) return null;

  return {
    async findAll(filter) {
      // PostgREST는 요청당 최대 1000행만 반환하므로, 전량 수집(6만+건) 이후에는
      // range 페이지네이션으로 전부 모아야 시장 통계/매칭이 부분 데이터로 계산되지 않는다.
      const PAGE = 1000;
      const all: Record<string, unknown>[] = [];
      for (let offset = 0; ; offset += PAGE) {
        let query = client.from("jobs").select("*").order("created_at", { ascending: false });
        if (filter) query = applySearchFilters(query, { ...filter, activeOnly: filter.activeOnly ?? false });
        const result = await query.range(offset, offset + PAGE - 1);
        const rows = unwrapList("JobRepository.findAll", result);
        all.push(...(rows as Record<string, unknown>[]));
        if (rows.length < PAGE) break;
      }
      return all.map((row) => mapRow(row));
    },
    async findById(id) {
      const result = await client.from("jobs").select("*").eq("id", id).maybeSingle();
      const row = unwrapMaybe("JobRepository.findById", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async create(input) {
      const now = new Date().toISOString();
      const { data, error } = await client
        .from("jobs")
        .insert({ ...toRow(input), title: input.title, company_name: input.companyName, created_at: now, updated_at: now })
        .select("*")
        .single();
      if (error || !data) throwDataSourceError("JobRepository.create", error ?? new Error("no data returned"));
      return mapRow(data as Record<string, unknown>);
    },
    async update(id, input) {
      const result = await client
        .from("jobs")
        .update({ ...toRow(input), updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      const row = unwrapMaybe("JobRepository.update", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async remove(id) {
      const { error } = await client.from("jobs").delete().eq("id", id);
      if (error) throwDataSourceError("JobRepository.remove", error);
      return true;
    },
    async search(filter) {
      const page = Math.max(1, filter.page ?? 1);
      // 큐레이션 후보군(250)·관리자 목록(500) 같은 서버 내부 대량 조회를 허용하기 위해 상한 500.
      const pageSize = Math.min(500, Math.max(1, filter.pageSize ?? 20));
      const start = (page - 1) * pageSize;

      /*
        키워드 검색은 좁은 표에서 거르고 세는 DB 함수로 보낸다(0076).
        jobs 에 바로 보내면 "총 N건"을 세려고 맞는 공고를 큰 표에서 다 읽어 "요양"이 3.5초였다.
      */
      if (filter.keyword?.trim() && !hasFiltersOutsideRpc(filter)) {
        const result = await client.rpc("search_jobs_keyword", {
          p_filter: toFilterParam(filter),
          p_sort: filter.sort ?? "recommended",
          p_limit: pageSize,
          p_offset: start,
        });
        if (result.error) throwDataSourceError("JobRepository.search", result.error);
        const rows = (result.data ?? []) as { job: Record<string, unknown>; total_count: number | string }[];
        return {
          items: rows.map((row) => mapRow(row.job)),
          total: rows[0] ? row0Total(rows[0]) : 0,
          page,
          pageSize,
        } satisfies JobSearchResult;
      }

      let query = client.from("jobs").select("*", filter.withTotal === false ? undefined : { count: filter.withTotal === "estimated" ? "estimated" : "exact" });
      query = applySearchFilters(query, filter);

      switch (filter.sort) {
        case "deadline":
          query = query.order("apply_deadline", { ascending: true, nullsFirst: false });
          break;
        case "salary_desc":
          query = query.order("salary_max", { ascending: false, nullsFirst: false });
          break;
        case "latest":
          query = query.order("posted_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
          break;
        case "recommended":
        default:
          query = query.order("midlife_recommendation_score", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
          break;
      }
      query = query.range(start, start + pageSize - 1);

      const result = await query;
      if (result.error) throwDataSourceError("JobRepository.search", result.error);
      const rows = (result.data ?? []) as Record<string, unknown>[];
      return {
        items: rows.map((row) => mapRow(row)),
        total: result.count ?? rows.length,
        page,
        pageSize,
      } satisfies JobSearchResult;
    },
    async searchRanked(filter, signal) {
      /* 함수가 모르는 조건이 오면 정렬을 포기하고 예전 방식으로 물러난다(hasFiltersOutsideRpc). */
      if (hasFiltersOutsideRpc(filter)) return this.search({ ...filter, sort: "recommended" });

      const page = Math.max(1, filter.page ?? 1);
      const pageSize = Math.min(500, Math.max(1, filter.pageSize ?? 20));
      const result = await client.rpc("search_jobs_scored", {
        p_profile: toProfileParam(signal),
        p_filter: toFilterParam(filter),
        p_limit: pageSize,
        p_offset: (page - 1) * pageSize,
      });
      if (result.error) throwDataSourceError("JobRepository.searchRanked", result.error);
      const rows = (result.data ?? []) as { job: Record<string, unknown>; match_score: number; total_count: number }[];
      return {
        items: rows.map((row) => mapRow(row.job)),
        total: rows[0] ? Number(row0Total(rows[0])) : 0,
        page,
        pageSize,
      } satisfies JobSearchResult;
    },
    async searchPointsInBox(filter, box, limit) {
      /*
        앱 "가까운" 정렬 후보. search() 와 같은 조건(applySearchFilters — 지역 · 직종 · 근무 형태 · 급여 · 검색어 등)에 좌표 네모를 더하고,
        id · 좌표만 받는다(공고 전체를 읽지 않게). 네모는 jobs_lng_lat_idx(0110)를 탄다. 좌표 없는 공고는 범위 조건에서 빠진다.
        검색어는 이 길에서 DB 함수(search_jobs_keyword)를 거치지 않고 ilike 로 거른다 — 네모가 먼저 좁혀 두어 가볍다.
      */
      let query = client.from("jobs").select("id,lat,lng", { count: "exact" });
      query = applySearchFilters(query, filter);
      query = query
        .gte("lat", box.minLat)
        .lte("lat", box.maxLat)
        .gte("lng", box.minLng)
        .lte("lng", box.maxLng)
        .range(0, Math.max(1, Math.min(1000, limit)) - 1);
      const result = await query;
      if (result.error) throwDataSourceError("JobRepository.searchPointsInBox", result.error);
      const rows = (result.data ?? []) as { id: string; lat: number | string | null; lng: number | string | null }[];
      const points = rows
        .map((r) => ({ id: String(r.id), lat: Number(r.lat), lng: Number(r.lng) }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      return { points, total: result.count ?? points.length };
    },
    async findByIds(ids) {
      const unique = [...new Set(ids)].filter(Boolean);
      if (unique.length === 0) return [];
      // in.(…) 이 주소에 실리므로 길어지지 않게 나눠 묻는다(uuid 60개 ≈ 2.2KB)
      const CHUNK = 60;
      const chunks: string[][] = [];
      for (let i = 0; i < unique.length; i += CHUNK) chunks.push(unique.slice(i, i + CHUNK));
      const results = await Promise.all(chunks.map((chunk) => client.from("jobs").select("*").in("id", chunk)));
      return results.flatMap((result) => (unwrapList("JobRepository.findByIds", result) as Record<string, unknown>[]).map((row) => mapRow(row)));
    },
    // 시장 통계 표본 · 분류 배치 · 직종 1건 조회 — 정의는 파일 끝(createJobAnalysisQueries)
    ...createJobAnalysisQueries(client),
    async findByExternalId(externalSource, externalId) {
      const result = await client
        .from("jobs")
        .select("*")
        .eq("external_source", externalSource)
        .eq("external_id", externalId)
        .maybeSingle();
      const row = unwrapMaybe("JobRepository.findByExternalId", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async upsertExternal(input) {
      const existingResult = await client
        .from("jobs")
        .select("id")
        .eq("external_source", input.externalSource)
        .eq("external_id", input.externalId)
        .maybeSingle();
      const existingRow = unwrapMaybe("JobRepository.upsertExternal.find", existingResult);

      const now = new Date().toISOString();
      if (existingRow) {
        const result = await client
          .from("jobs")
          .update({ ...toRow(input), updated_at: now })
          .eq("id", existingRow.id as string)
          .select("*")
          .single();
        if (result.error || !result.data) {
          throwDataSourceError("JobRepository.upsertExternal.update", result.error ?? new Error("no data returned"));
        }
        return { job: mapRow(result.data as Record<string, unknown>), isNew: false };
      }

      const { data, error } = await client
        .from("jobs")
        .insert({ ...toRow(input), title: input.title, company_name: input.companyName, created_at: now, updated_at: now })
        .select("*")
        .single();
      if (error || !data) throwDataSourceError("JobRepository.upsertExternal.insert", error ?? new Error("no data returned"));
      return { job: mapRow(data as Record<string, unknown>), isNew: true };
    },
    async upsertExternalMany(inputs) {
      if (inputs.length === 0) return { newCount: 0, updatedCount: 0, errorCount: 0 };

      const externalSource = inputs[0].externalSource;
      const externalIds = inputs.map((i) => i.externalId);
      const existingResult = await client
        .from("jobs")
        .select("external_id")
        .eq("external_source", externalSource)
        .in("external_id", externalIds);
      const existingIds = new Set(
        (unwrapList("JobRepository.upsertExternalMany.find", existingResult) as { external_id: string }[]).map(
          (r) => r.external_id,
        ),
      );

      const now = new Date().toISOString();
      // created_at은 DB default(now())에 맡긴다 - payload에 넣으면 upsert 갱신 시 기존 값이 덮인다.
      const rows = inputs.map((input) => ({
        ...toRow(input),
        title: input.title,
        company_name: input.companyName,
        updated_at: now,
      }));

      const { error } = await client.from("jobs").upsert(rows, { onConflict: "external_source,external_id" });
      if (!error) {
        const newCount = inputs.filter((i) => !existingIds.has(i.externalId)).length;
        return { newCount, updatedCount: inputs.length - newCount, errorCount: 0 };
      }

      // 배치 실패 시 건별 폴백 - 한 건의 매핑 오류가 페이지 전체를 잃게 하지 않는다.
      let newCount = 0;
      let updatedCount = 0;
      let errorCount = 0;
      for (const input of inputs) {
        try {
          const { isNew } = await this.upsertExternal(input);
          if (isNew) newCount += 1;
          else updatedCount += 1;
        } catch {
          errorCount += 1;
        }
      }
      return { newCount, updatedCount, errorCount };
    },
    async deactivateStale(externalSource, fetchedBefore, options) {
      // UPDATE 한 번으로 다 끄면 대상이 수만 건일 때 DB 제한 시간(8초)에 걸린다 — 나눠서 끈다(job-stale-deactivation.ts).
      const store: StaleJobStore = {
        async listStale({ externalSource: source, before, from, limit }) {
          // is_active=true 조건은 빼면 안 된다 — 게시 중 공고만 담은 부분 색인 idx_jobs_external_fetched_active(0116,
          // WHERE is_active)를 타게 하는 조건이다. 색인이 없으면 (external_source, fetched_at) 색인으로 예전처럼 돈다.
          let query = client
            .from("jobs")
            .select("id, fetched_at")
            .eq("external_source", source)
            .eq("is_active", true)
            .lt("fetched_at", before);
          if (from) query = query.gte("fetched_at", from);
          const result = await query.order("fetched_at", { ascending: true }).limit(limit);
          if (result.error) throwDataSourceError("JobRepository.deactivateStale.list", result.error);
          return ((result.data ?? []) as { id: string; fetched_at: string }[]).map((r) => ({
            id: String(r.id),
            fetchedAt: String(r.fetched_at),
          }));
        },
        async deactivate({ ids, before, closedAt }) {
          const { data, error } = await client
            .from("jobs")
            .update({ is_active: false, closed_at: closedAt })
            .in("id", ids)
            .eq("is_active", true)
            .lt("fetched_at", before)
            .select("id");
          if (error) throwDataSourceError("JobRepository.deactivateStale", error);
          return (data ?? []).length;
        },
      };
      const result = await deactivateStaleInBatches(store, externalSource, fetchedBefore, {
        deadlineAt: options?.deadlineAt,
      });
      if (!result.finished) {
        console.warn(
          `[JobRepository.deactivateStale] ${externalSource}: 시간 상한에서 멈춤(${result.deactivated}건 끔). 남은 공고는 다음 동기화가 이어서 끈다.`,
        );
      }
      return result;
    },
  };
}

/*
  시장 통계 · 경력 갭 · 직업 분류가 읽는 열. 공고 전체(select *)에는 raw_payload 같은 큰 열이 있어
  직종 하나만 통째로 읽어도 수십 MB 가 된다. 요구조건 추출(lib/career-gap/requirement-normalizer) ·
  지원 가능 판정(services/job-match.service evaluateJobFit) · 화면 목록(제목 · 회사)이 쓰는 열만 둔다.
  mapRow 가 기본값을 채우므로 is_active · status · region · created_at 은 빼면 안 된다(빠지면 활성 · 서울로 읽힌다).
*/
const MARKET_SAMPLE_COLUMNS = [
  "id",
  "title",
  "company_name",
  "description",
  "requirements",
  "qualification_requirements",
  "education_requirement",
  "tags",
  "preferred_qualifications",
  "preferential_codes",
  "occupation_code",
  "job_category",
  "employment_destination_id",
  "region",
  "work_type",
  "salary_type",
  "salary_min",
  "salary_max",
  "is_beginner_friendly",
  "career_requirement",
  "status",
  "is_active",
  "posted_at",
  "created_at",
  "updated_at",
].join(",");

/* 직업 분류(classifyJob)는 제목 · 회사 · 본문만 본다. */
const CLASSIFY_COLUMNS = "id,title,company_name,description,job_category,employment_destination_id,region,status,is_active,posted_at,created_at,updated_at";

function clampPageLimit(limit: number): number {
  return Math.max(1, Math.min(1000, Math.floor(limit) || 1));
}

/**
 * 직종 하나를 통째로 읽지 않는 조회들(findAll 대신). 감사(2026-12-09 #5): 경력 갭이 직종 공고를 마감 포함
 * 1000건씩 전부 모아(요양보호사 4.5만 건) 분석 1번에 2번 읽었고, 검색 기록 서버 함수는 1건을 쓰려고 직종 전체를 읽었다.
 */
function createJobAnalysisQueries(client: NonNullable<ReturnType<typeof createAdminSupabaseClient>>) {
  return {
    async findMarketSample({ jobCategory, postedSince, limit, categoryPrefixes }: MarketSampleParams): Promise<Job[]> {
      const max = clampPageLimit(limit);
      // 직종 묶음이면 앞자리로(idx_jobs_active_category_pattern — 62% 같은 큰 묶음도 20ms 안팎, 12-11 확인)
      const prefixes = (categoryPrefixes ?? []).filter((p) => /^[0-9A-Za-z]+$/.test(p));
      const prefixFilter = prefixes.map((p) => `job_category.like.${p}%`).join(",");
      const activeQuery = client.from("jobs").select(MARKET_SAMPLE_COLUMNS);
      const closedQuery = client.from("jobs").select(MARKET_SAMPLE_COLUMNS);
      /* 게시 중 공고 최신순. is_active · published 조건이 idx_jobs_active_latest(부분 색인)를 타게 해 큰 직종도 수십 ms. */
      const activeResult = await (prefixes.length ? activeQuery.or(prefixFilter) : activeQuery.eq("job_category", jobCategory))
        .eq("is_active", true)
        .eq("status", "published")
        .order("posted_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(max);
      const active = unwrapList("JobRepository.findMarketSample(active)", activeResult) as unknown as Record<string, unknown>[];
      if (active.length >= max) return active.map((row) => mapRow(row));

      /* 게시 중 공고가 모자란 작은 직종은 기간 안 마감 공고로 채운다(예전 범위: 활성 + 최근 N일). 게시일이 없으면 등록일로 본다. */
      const closedResult = await (prefixes.length ? closedQuery.or(prefixFilter) : closedQuery.eq("job_category", jobCategory))
        .eq("is_active", false)
        .or(`posted_at.gte.${postedSince},and(posted_at.is.null,created_at.gte.${postedSince})`)
        .order("posted_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(max - active.length);
      const closed = unwrapList("JobRepository.findMarketSample(closed)", closedResult) as unknown as Record<string, unknown>[];
      return [...active, ...closed].map((row) => mapRow(row));
    },
    async findActivePageByCategory({ jobCategory, afterId, limit }: { jobCategory: string; afterId?: string; limit: number }): Promise<Job[]> {
      let query = client
        .from("jobs")
        .select(CLASSIFY_COLUMNS)
        .eq("job_category", jobCategory)
        .eq("is_active", true)
        .eq("status", "published");
      if (afterId) query = query.gt("id", afterId);
      const result = await query.order("id", { ascending: true }).limit(clampPageLimit(limit));
      const rows = unwrapList("JobRepository.findActivePageByCategory", result) as unknown as Record<string, unknown>[];
      return rows.map((row) => mapRow(row));
    },
    async findOneByCategory(jobCategory: string): Promise<Job | null> {
      /* 정렬 없이 1건 — 직종 색인(idx_jobs_category_region)에서 바로 끝난다. 없는 직종도 색인만 보고 끝난다. */
      const result = await client.from("jobs").select("*").eq("job_category", jobCategory).limit(1).maybeSingle();
      const row = unwrapMaybe("JobRepository.findOneByCategory", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
  };
}
