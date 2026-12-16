import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { throwDataSourceError } from "@/lib/data/errors";
import { isSupabaseMode } from "@/lib/data/mode";
import { mockAdminUsers } from "@/mocks/users.mock";
import { labelAgeGroup, labelEmploymentStatus, labelRegion, EMPLOYMENT_STATUS_LABELS, REGION_LABELS } from "@/lib/labels";
import type { AdminUserListItem, AgeGroup, EmploymentStatus, LeadGrade, Region } from "@/types";
import { NOT_AI_TEST_RESULT } from "@/lib/assessment/ai-test";
import { channelLabel, platformLabel } from "@/lib/stats/labels";
import { kstDate } from "@/lib/utils/kst-time";
import { fetchAllPages, ilikeAnyFilter, readPageWithTotal } from "@/lib/data/postgrest-paging";

export interface AdminUserListFilter {
  page?: number;
  pageSize?: number;
  /** 이름/이메일/전화번호 검색어 (스펙 25번) */
  keyword?: string;
  leadGrade?: LeadGrade;
  /**
   * 영업 등급(1순위 · 2순위 · 일반)으로 거르기. 영업 리드와 같은 계산(getSalesLeads)을 쓴다(이사님 요청 9번 — 분류를 하나로).
   * 영업 리드 명단 범위(최근 가입 1,000명 + 처리 중인 상담 신청 회원) 밖의 회원은 이 거르기에 걸리지 않는다.
   */
  salesPriority?: 1 | 2 | 3;
  employmentStatus?: EmploymentStatus;
  region?: Region;
  marketingConsent?: boolean;
  /** 직업검사 완료 여부 */
  assessmentCompleted?: boolean;
  /** 지원금검사 완료 여부 */
  supportCompleted?: boolean;
  /** 테스트 · 직원 · 관리자 계정도 보일지(기본은 숨김) */
  includeTest?: boolean;
}

export interface AdminUserListResult {
  items: AdminUserListItem[];
  total: number;
  /** 숨겨 둔 테스트 · 직원 · 관리자 계정 수(includeTest 가 아닐 때만 셈) */
  hiddenTest?: number;
  page: number;
  pageSize: number;
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
/**
 * 거르기로 남은 회원 id 를 `.in('id', …)` 로 요청 주소에 그대로 싣는 상한.
 * uuid 하나가 37자라 수백 개를 넘으면 주소가 너무 길어 요청이 거절된다. 넘으면 다른 길(아래 pageOfRestricted)로 간다.
 */
const IN_LIST_LIMIT = 200;
/** 이름 · 이메일 · 전화번호 검색 열 */
const KEYWORD_COLUMNS = ["name", "email", "phone"];

/**
 * 거르기 결과가 IN_LIST_LIMIT 를 넘을 때: 기본 조건(테스트 숨김 · 검색어 · 동의)으로 고른 회원을
 * 가입 최신순으로 받아 두고, 그중 거르기에 남은 회원만 추려 이번 쪽(page)의 id 와 전체 수를 낸다.
 */
export function pageOfRestricted(
  candidates: { id: string }[],
  restrictedIds: string[],
  offset: number,
  pageSize: number,
): { ids: string[]; total: number } {
  const allowed = new Set(restrictedIds);
  const matched = candidates.filter((c) => allowed.has(c.id));
  return { ids: matched.slice(offset, offset + pageSize).map((c) => c.id), total: matched.length };
}

/** user_id 한 열만 1000행씩 끝까지 읽어 중복 없이 돌려준다(거르기용). */
async function readUserIds(
  context: string,
  fetchPage: (from: number, to: number) => PromiseLike<{ data: { user_id: string | null }[] | null; error: unknown }>,
): Promise<string[]> {
  const rows = await fetchAllPages(context, fetchPage);
  return [...new Set(rows.map((r) => r.user_id).filter((id): id is string => Boolean(id)).map(String))];
}

function intersectIdSets(sets: string[][]): string[] | null {
  if (sets.length === 0) return null;
  let result: Set<string> = new Set(sets[0]);
  for (const ids of sets.slice(1)) {
    const set = new Set(ids);
    result = new Set([...result].filter((id: string) => set.has(id)));
  }
  return [...result];
}

/**
 * /admin/users 실DB 목록 조회 (스펙 24/25/48번).
 *
 * profiles를 기준으로 server-side pagination + 검색을 수행하고, Lead Grade / 취업상태 / 지역 /
 * 직업검사·지원금검사 완료 여부 필터는 "id만" 조회하는 소규모 보조 쿼리로 교집합을 구한 뒤
 * `.in('id', ids)`로 좁힌다 (N+1 방지 - 필터 쿼리는 페이지 크기와 무관하게 고정된 개수).
 * 화면에 필요한 부가 정보(취업상태/지역/Lead/유입경로)는 "현재 페이지에 표시될 회원 id들"에 대해서만
 * batch(`in`) 조회한다.
 */
/**
 * 숨겨진 테스트 · 직원 계정 수. 검색어가 있으면 그 검색어에 걸리는 것만 센다
 * ("이름으로 찾았는데 0명"일 때 "테스트 계정 보기 (1)"로 단서가 되게).
 */
function hiddenTestQuery(client: NonNullable<ReturnType<typeof createAdminSupabaseClient>>, keyword?: string) {
  let q = client.from("profiles").select("id", { count: "exact", head: true }).or("role.neq.USER,is_test.eq.true");
  const keywordOr = ilikeAnyFilter(KEYWORD_COLUMNS, keyword);
  if (keywordOr) q = q.or(keywordOr);
  return q;
}

export async function listAdminUsersPaged(filter: AdminUserListFilter = {}): Promise<AdminUserListResult> {
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, filter.pageSize ?? DEFAULT_PAGE_SIZE));

  if (!isSupabaseMode()) {
    return listAdminUsersPagedMock(filter, page, pageSize);
  }

  const client = createAdminSupabaseClient();
  if (!client) {
    throwDataSourceError("listAdminUsersPaged", new Error("Supabase admin client unavailable"));
  }

  const restrictionQueries: Promise<string[]>[] = [];

  // 거르기용 id 목록은 모두 1000행씩 끝까지 읽는다(예전에는 1000행에서 잘려 그 밖의 회원이 거르기에서 빠졌다, 12-09 점검).
  if (filter.leadGrade) {
    const grade = filter.leadGrade;
    // 리드 저장소 findAll 은 이름 · 지역까지 붙이느라 무겁고 1000행에서 잘린다. 여기는 user_id 만 있으면 된다.
    restrictionQueries.push(
      readUserIds("listAdminUsersPaged.leadGrade", (from, to) =>
        client.from("leads").select("user_id").eq("grade", grade).order("user_id").range(from, to),
      ),
    );
  }
  if (filter.salesPriority) {
    restrictionQueries.push(
      (async () => {
        // 필요할 때만 불러온다(server-only 모듈이라 정적으로 불러오면 이 파일을 쓰는 점검 스크립트가 tsx 로 안 돈다).
        const { getSalesLeads } = await import("./sales-leads.service");
        const leads = await getSalesLeads();
        return leads.filter((l) => l.priority === filter.salesPriority).map((l) => l.userId);
      })(),
    );
  }
  if (filter.employmentStatus) {
    const status = filter.employmentStatus;
    restrictionQueries.push(
      readUserIds("listAdminUsersPaged.employmentStatus", (from, to) =>
        client.from("career_profiles").select("user_id").eq("employment_status", status).order("user_id").range(from, to),
      ),
    );
  }
  if (filter.region) {
    const region = filter.region;
    restrictionQueries.push(
      readUserIds("listAdminUsersPaged.region", (from, to) =>
        client.from("career_profiles").select("user_id").eq("preferred_region", region).order("user_id").range(from, to),
      ),
    );
  }
  if (filter.assessmentCompleted) {
    restrictionQueries.push(
      readUserIds("listAdminUsersPaged.assessmentCompleted", (from, to) =>
        client
          .from("assessment_results")
          .select("user_id")
          .not("user_id", "is", null)
          .or(NOT_AI_TEST_RESULT)
          .order("id")
          .range(from, to),
      ),
    );
  }
  if (filter.supportCompleted) {
    restrictionQueries.push(
      readUserIds("listAdminUsersPaged.supportCompleted", (from, to) =>
        client
          .from("support_assessment_sessions")
          .select("user_id")
          .eq("status", "completed")
          .not("user_id", "is", null)
          .order("id")
          .range(from, to),
      ),
    );
  }

  const restrictionSets = await Promise.all(restrictionQueries);
  const restrictedIds = intersectIdSets(restrictionSets);

  if (restrictedIds !== null && restrictedIds.length === 0) {
    return { items: [], total: 0, page, pageSize };
  }

  const PROFILE_COLUMNS = "id,name,email,phone,marketing_consent,created_at,last_active_at,role,is_test";
  const keywordOr = ilikeAnyFilter(KEYWORD_COLUMNS, filter.keyword);
  const offset = (page - 1) * pageSize;
  // 숨긴 계정 수는 목록과 같이 묻는다(PostgREST 빌더는 await 해야 출발하므로 Promise.resolve 로 바로 보낸다).
  const hiddenPromise = filter.includeTest
    ? Promise.resolve({ count: undefined, error: null })
    : Promise.resolve(hiddenTestQuery(client, filter.keyword));

  let data: Record<string, unknown>[];
  let total: number;
  if (restrictedIds !== null && restrictedIds.length > IN_LIST_LIMIT) {
    // 거르기에 남은 회원이 많으면 .in 주소가 너무 길어진다 → 기본 조건 회원 id 를 최신순으로 받아 메모리에서 추린다.
    const candidates = await fetchAllPages<{ id: string }>("listAdminUsersPaged.candidates", (from, to) => {
      let q = client.from("profiles").select("id");
      if (!filter.includeTest) q = q.eq("role", "USER").eq("is_test", false);
      if (keywordOr) q = q.or(keywordOr);
      if (filter.marketingConsent !== undefined) q = q.eq("marketing_consent", filter.marketingConsent);
      return q.order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to);
    });
    const picked = pageOfRestricted(candidates, restrictedIds, offset, pageSize);
    total = picked.total;
    if (picked.ids.length === 0) {
      data = [];
    } else {
      const res = await client.from("profiles").select(PROFILE_COLUMNS).in("id", picked.ids);
      if (res.error) throwDataSourceError("listAdminUsersPaged.profiles", res.error);
      const byId = new Map(((res.data ?? []) as Record<string, unknown>[]).map((r) => [String(r.id), r]));
      data = picked.ids.map((id) => byId.get(id)).filter((r): r is Record<string, unknown> => Boolean(r));
    }
  } else {
    // 같은 조건을 목록 · (범위 밖 쪽일 때) 세기에 똑같이 건다.
    // (빌더 타입을 제네릭으로 넘기면 tsc 가 "타입이 너무 깊다"(TS2589)며 멈춰서 여기서만 형을 바꿔 끼운다 — supabase-event-logger 와 같은 방식)
    type FilterBuilder = {
      eq(column: string, value: unknown): FilterBuilder;
      or(filter: string): FilterBuilder;
      in(column: string, values: string[]): FilterBuilder;
    };
    function withFilters<T>(builder: T): T {
      let q = builder as unknown as FilterBuilder;
      // 테스트 · 직원 · 관리자 계정은 기본으로 숨긴다(지우지는 않음). "테스트 계정 보기"를 켜면 함께 보인다.
      if (!filter.includeTest) q = q.eq("role", "USER").eq("is_test", false);
      // 검색어 속 괄호 · 쉼표 · 점 · 따옴표가 or 문법을 깨지 않게 감싸서 넣는다(예전에는 "(주)" 검색이 오류).
      if (keywordOr) q = q.or(keywordOr);
      if (filter.marketingConsent !== undefined) q = q.eq("marketing_consent", filter.marketingConsent);
      if (restrictedIds !== null) q = q.in("id", restrictedIds);
      return q as unknown as T;
    }

    // 가입 시각이 같은 회원끼리 쪽마다 순서가 바뀌어 빠지거나 겹치지 않게 id 로 한 번 더 정렬한다(위 candidates 경로와 같은 순서).
    // 마지막 쪽 뒤(처리 · 거르기로 수가 줄었는데 예전 쪽 번호)는 416 오류 대신 빈 쪽 + 전체 수로 돌려준다.
    const pageRes = await readPageWithTotal<Record<string, unknown>>(
      "listAdminUsersPaged.profiles",
      () =>
        withFilters(client.from("profiles").select(PROFILE_COLUMNS, { count: "exact" }))
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + pageSize - 1),
      () => withFilters(client.from("profiles").select("id", { count: "exact", head: true })),
    );
    data = pageRes.rows;
    total = pageRes.total;
  }
  const hiddenRes = await hiddenPromise;
  if (hiddenRes.error) throwDataSourceError("listAdminUsersPaged.hiddenTest", hiddenRes.error);

  const rows = data;
  const ids = rows.map((r) => String(r.id));

  const [careerResult, leadsResult, acquisitionResult, signupResult] = await Promise.all([
    ids.length > 0
      ? client
          .from("career_profiles")
          .select("user_id,age_group,preferred_region,employment_status,desired_job_categories")
          .in("user_id", ids)
      : Promise.resolve({ data: [], error: null }),
    ids.length > 0
      ? client.from("leads").select("user_id,grade,score,primary_interest").in("user_id", ids)
      : Promise.resolve({ data: [], error: null }),
    ids.length > 0
      ? client.from("user_acquisition").select("*").in("user_id", ids)
      : Promise.resolve({ data: [], error: null }),
    // 어디서 가입했는지(웹 · 앱). 오래된 것부터 읽어 회원마다 첫 가입 기록을 쓴다.
    ids.length > 0
      ? client.from("activity_events").select("user_id,source").eq("event_type", "signup_completed").in("user_id", ids).order("occurred_at")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (careerResult.error) throwDataSourceError("listAdminUsersPaged.career", careerResult.error);
  if (leadsResult.error) throwDataSourceError("listAdminUsersPaged.leads", leadsResult.error);
  if (acquisitionResult.error) throwDataSourceError("listAdminUsersPaged.acquisition", acquisitionResult.error);
  if (signupResult.error) throwDataSourceError("listAdminUsersPaged.signup", signupResult.error);

  const careerByUser = new Map((careerResult.data ?? []).map((r) => [String((r as { user_id: string }).user_id), r]));
  const leadByUser = new Map((leadsResult.data ?? []).map((r) => [String((r as { user_id: string }).user_id), r]));
  const acquisitionByUser = new Map(
    (acquisitionResult.data ?? []).map((r) => [String((r as { user_id: string }).user_id), r]),
  );

  const platformByUser = new Map<string, string>();
  for (const r of (signupResult.data ?? []) as { user_id: string; source: string | null }[]) {
    if (!platformByUser.has(r.user_id)) platformByUser.set(r.user_id, platformLabel(r.source));
  }

  const items: AdminUserListItem[] = rows.map((row) => {
    const id = String(row.id);
    const career = careerByUser.get(id) as
      | { age_group?: AgeGroup; preferred_region?: Region; employment_status?: EmploymentStatus }
      | undefined;
    const lead = leadByUser.get(id) as { grade?: LeadGrade; score?: number; primary_interest?: string } | undefined;
    const acquisition = acquisitionByUser.get(id) as { utm_source?: string | null; self_source?: string | null } | undefined;
    const channel = acquisition?.utm_source || acquisition?.self_source;

    return {
      id,
      name: (row.name as string | null) ?? "-",
      email: (row.email as string | null) ?? "-",
      phone: (row.phone as string | null) ?? "-",
      ageGroup: labelAgeGroup(career?.age_group),
      region: labelRegion(career?.preferred_region),
      employmentStatus: labelEmploymentStatus(career?.employment_status),
      signupChannel: channel ? channelLabel(channel) : "-",
      signupPlatform: platformByUser.get(id),
      joinedAt: kstDate(String(row.created_at)),
      leadGrade: lead?.grade ?? "D",
      leadScore: lead?.score,
      primaryInterest: lead?.primary_interest ?? undefined,
      marketingConsent: Boolean(row.marketing_consent),
      lastActiveAt: (row.last_active_at as string | null) ?? undefined,
      isTestAccount: Boolean(row.is_test) || row.role !== "USER",
      isStaff: row.role !== "USER",
    };
  });

  return { items, total, page, pageSize, hiddenTest: hiddenRes.count ?? undefined };
}

/**
 * Mock Mode 목록 조회. Mock 데이터는 이미 한글 라벨(예: "서울", "경력단절")로 저장돼 있어
 * employmentStatus/region 필터는 코드값(Region/EmploymentStatus)을 한글 라벨로 변환해 비교한다.
 */
function listAdminUsersPagedMock(
  filter: AdminUserListFilter,
  page: number,
  pageSize: number,
): AdminUserListResult {
  let items = [...mockAdminUsers];

  if (filter.keyword?.trim()) {
    const kw = filter.keyword.trim().toLowerCase();
    items = items.filter(
      (u) => u.name.toLowerCase().includes(kw) || u.email.toLowerCase().includes(kw) || u.phone.includes(kw),
    );
  }
  if (filter.leadGrade) items = items.filter((u) => u.leadGrade === filter.leadGrade);
  if (filter.marketingConsent !== undefined) {
    items = items.filter((u) => (u.marketingConsent ?? true) === filter.marketingConsent);
  }
  if (filter.employmentStatus) {
    const label = EMPLOYMENT_STATUS_LABELS[filter.employmentStatus];
    items = items.filter((u) => u.employmentStatus === label);
  }
  if (filter.region) {
    const label = REGION_LABELS[filter.region];
    items = items.filter((u) => u.region === label);
  }

  const total = items.length;
  const offset = (page - 1) * pageSize;
  return { items: items.slice(offset, offset + pageSize), total, page, pageSize };
}
