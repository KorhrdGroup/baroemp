import { revalidateTag, unstable_cache } from "next/cache";
import { getSupportProgramRepository, getSupportProgramRuleRepository } from "@/lib/repositories";
import { CAREER_RELEVANCE_THRESHOLD } from "@/lib/support/career-relevance";
import type { SupportProgram, SupportProgramRule } from "@/types";

/**
 * 지원금 진단 결과를 "볼 때마다 새로 계산"하는 데 쓰는 지원금 목록(12-10 결정).
 *
 * 결과를 열 때마다 지원금 690여 건(select *: 원문 응답 포함 약 5MB)과 판정 규칙(50건씩 나눠 11번)을 DB 에서 읽으면 무겁다.
 * 화면에 상관없는 큰 칸(원문 응답 · 본문 · 서류 목록)을 걷어 낸 가벼운 목록을 Next 데이터 캐시에 10분 둔다.
 * - 캐시 한 칸은 2MB 까지라(넘으면 개발 서버는 오류, 운영은 경고 뒤 캐시 안 함) 큰 칸을 꼭 걷는다.
 * - 마감 · 개인 대상 거르기는 여기서 하지 않는다 — 캐시가 최대 10분 묵으므로 "지금" 기준 거르기는 부르는 쪽에서 한다.
 * - Next 밖(시험 · 스크립트)에서는 캐시 없이 바로 읽는다.
 * - 지원금이 바뀌면 invalidateSupportMatchCatalog() 로 비운다. 단 Next 밖(로컬 스크립트 · 다른 앱이 DB 를 바로 고침)에서는
 *   비울 수 없어 최대 10분 뒤에 반영된다(전량 동기화 scripts/run-support-full-sync.ts 등이 그렇다).
 */
export interface SupportMatchCatalog {
  /** 게시 중 · 사용 중 · 취업 관련도 기준 이상(개인 · 기업 모두). 큰 칸은 비어 있다. */
  programs: SupportProgram[];
  /** 위 제도의 활성 판정 규칙 */
  rules: SupportProgramRule[];
  /** 이 목록을 DB 에서 읽은 때(ISO) */
  loadedAt: string;
}

export const SUPPORT_MATCH_CATALOG_TAG = "support-match-catalog";
export const SUPPORT_MATCH_CATALOG_REVALIDATE_SECONDS = 600;

/**
 * 판정 · 결과 카드에 쓰지 않는 칸을 비운다(상세 화면은 findById 로 따로 읽는다).
 *
 * 남기는 칸은 실제로 읽는 곳이 있다(12-10 grep 확인):
 * - 판정(support-eligibility · special-target · match-candidates): 나이 · 지역 · 직종 · 태그 · 고용 상태 · 소득/경력/가구/학력 조건 ·
 *   관련 자격 · targetConditions · targetDescription · 마감일 · 활성/게시/대상 · 관련도
 * - 묶기(groupSupportMatches): id · category · audience
 * - 결과 카드(웹 SupportProgramCard · 앱 toAppSupportCard): title · organization(Name) · regionScope · supportAmountText ·
 *   applicationPeriod · applicationEndAt
 * 걷는 칸 가운데 applyUrl · sourceUrl · contact · departmentName 은 상세(APP_SUPPORT_DETAIL_FIELDS)에서만 쓰고, 상세는 findById 로 다시 읽는다.
 */
export function slimSupportProgram(program: SupportProgram): SupportProgram {
  return {
    ...program,
    // 카드는 organizationName ?? organization 으로 읽는다 — 같은 값이면 한 번만 싣는다.
    organizationName: program.organizationName === program.organization ? undefined : program.organizationName,
    summary: "",
    description: "",
    rawPayload: undefined,
    eligibilityRaw: undefined,
    benefitDescription: undefined,
    requiredDocuments: [],
    careerRelevanceReasons: [],
    applicationMethod: undefined,
    applicationStartAt: undefined,
    applyUrl: undefined,
    sourceUrl: undefined,
    contact: undefined,
    departmentName: undefined,
    organizationType: undefined,
    jobCondition: undefined,
    applyStartAt: undefined,
    applyEndAt: undefined,
    closedAt: undefined,
    externalSource: undefined,
    externalId: undefined,
    fetchedAt: undefined,
  };
}

async function loadSupportMatchCatalog(): Promise<SupportMatchCatalog> {
  /*
    TODO(1,000건 상한): Supabase findAll 은 페이지를 나누지 않는 한 번 읽기라 PostgREST 기본 상한 1,000행에서 조용히 잘린다.
    지금 대상(활성 · 관련도 기준 이상)은 690건(12-10)이라 괜찮지만, 1,000건에 가까워지면 fetchAllPages 로 나눠 읽게 바꿔야 한다.
  */
  const all = await getSupportProgramRepository().findAll({
    activeOnly: true,
    minCareerRelevanceScore: CAREER_RELEVANCE_THRESHOLD,
  });
  const programs = all.map(slimSupportProgram);
  const rules = await getSupportProgramRuleRepository().findByProgramIds(programs.map((p) => p.id));
  return { programs, rules, loadedAt: new Date().toISOString() };
}

const loadCachedSupportMatchCatalog = unstable_cache(loadSupportMatchCatalog, ["support-match-catalog-v2"], {
  revalidate: SUPPORT_MATCH_CATALOG_REVALIDATE_SECONDS,
  tags: [SUPPORT_MATCH_CATALOG_TAG],
});

/**
 * 가벼운 지원금 목록 캐시를 비운다. 지원금을 고치거나 끄는 서버 액션 · 동기화 라우트 끝에서 부른다.
 * { expire: 0 }: 다음 요청이 묵은 목록을 받지 않고 새로 읽는다(이 Next 16 의 revalidateTag 는 둘째 인자가 필수 — 한 인자 꼴은 지원 중단).
 * Next 요청 밖(스크립트 · 시험)에서는 revalidateTag 가 "static generation store missing" 으로 던진다 — 그때는 할 수 있는 게 없어 조용히 넘어간다.
 * 반환: 실제로 비웠으면 true.
 */
export function invalidateSupportMatchCatalog(): boolean {
  try {
    revalidateTag(SUPPORT_MATCH_CATALOG_TAG, { expire: 0 });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes("static generation store missing")) return false;
    throw error;
  }
}

export async function getSupportMatchCatalog(): Promise<SupportMatchCatalog> {
  try {
    return await loadCachedSupportMatchCatalog();
  } catch (error) {
    // Next 요청 밖(node 시험 · tsx 스크립트)에는 데이터 캐시가 없다 — 그때만 바로 읽는다.
    if (error instanceof Error && error.message.includes("incrementalCache missing")) return loadSupportMatchCatalog();
    throw error;
  }
}

/** 신청 마감일이 지났는지. 마감일이 없거나 읽을 수 없으면 지나지 않은 것으로 본다(12-10: 마감일 없는 건 그대로). */
export function isSupportEnded(program: Pick<SupportProgram, "applicationEndAt">, now: Date = new Date()): boolean {
  if (!program.applicationEndAt) return false;
  const end = Date.parse(program.applicationEndAt);
  return Number.isFinite(end) && end < now.getTime();
}
