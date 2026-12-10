import { findCareerProfileByUserId, getSupportAssessmentSessionRepository, getSupportProgramRepository } from "@/lib/repositories";
import { SUPPORT_CATEGORY_LABELS } from "@/types";
import { CAREER_RELEVANCE_THRESHOLD } from "@/lib/support/career-relevance";
import { groupSupportMatches } from "@/lib/app-shell/support-result";
import { getAnonymousCareerSignal } from "./job-search.service";
import { evaluateSupportEligibilityBatch, type SupportMatchDetail, type SupportMatchProfile } from "./support-eligibility.service";
import { computeSupportMatches, SUPPORT_RESULT_LIMIT } from "./support-assessment.service";
import { getSupportMatchCatalog, isSupportEnded } from "./support-match-catalog.service";
import type {
  CareerProfile,
  MatchResult,
  SupportAssessmentSession,
  SupportCategory,
  SupportEligibilityGrade,
  SupportProgram,
  SupportSearchFilter,
} from "@/types";

export interface SupportProgramWithMatch extends SupportProgram {
  match?: SupportMatchDetail | null;
}

export interface SupportSearchParams extends SupportSearchFilter {
  userId?: string;
  anonymousId?: string;
}

export interface SupportSearchView {
  items: SupportProgramWithMatch[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * 로그인 사용자는 Career Profile, 비회원은 최근 검사 신호(anonymousId)로부터
 * Support Eligibility 판정에 쓸 SupportMatchProfile을 만든다. Job Detail의
 * evaluateJobFit(getAnonymousCareerSignal(...))와 동일한 철학을 지원제도에 적용한 버전이다.
 */
export async function resolveSupportMatchProfile(
  userId?: string,
  anonymousId?: string,
): Promise<SupportMatchProfile | undefined> {
  let profile: CareerProfile | undefined;
  if (userId) profile = (await findCareerProfileByUserId(userId)) ?? undefined;
  else if (anonymousId) profile = await getAnonymousCareerSignal(anonymousId);
  if (!profile) return undefined;
  /*
    취업 프로필에는 가구 특성(한부모 · 장애 · 기초수급 · 유공자)이 없다. 최근 지원금 진단에서 답한 값을 같이 넘겨
    진단 결과 · 목록 · 상세의 "특정 대상" 점수가 같게 한다(12-10). 진단을 안 했으면 비워 둔다(= 모름).
  */
  const householdTraits = await findRecentHouseholdTraits({ userId, anonymousId }).catch(() => undefined);
  return {
    householdTraits,
    ageGroup: profile.ageGroup,
    region: profile.region,
    employmentStatus: profile.employmentStatus,
    desiredStartTiming: profile.desiredStartTiming,
    trainingWillingness: profile.isOpenToTraining ? 4 : undefined,
    heldQualifications: profile.heldQualifications,
    desiredJobCategories: profile.desiredJobCategories,
    currentJobCategory: profile.desiredJobCategories?.[0],
    careerBreak: (profile.careerBreakMonths ?? 0) > 0,
    careerBreakMonths: profile.careerBreakMonths,
  };
}

/** 최근 지원금 진단(끝낸 것 먼저, 없으면 진행 중)에서 답한 가구 특성. 답한 적이 없으면 undefined. */
async function findRecentHouseholdTraits(owner: { userId?: string; anonymousId?: string }): Promise<string[] | undefined> {
  if (!owner.userId && !owner.anonymousId) return undefined;
  const sessions = await getSupportAssessmentSessionRepository().findAll(
    owner.userId ? { userId: owner.userId } : { anonymousId: owner.anonymousId },
  );
  const answered = sessions.filter((s) => Array.isArray(s.answers?.householdTraits));
  const latest = (list: SupportAssessmentSession[]) => [...list].sort((a, b) => (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0))[0];
  return (latest(answered.filter((s) => s.status === "completed")) ?? latest(answered))?.answers.householdTraits;
}

/**
 * 지원제도 목록 · 필터 검색(옛 /support 목록 화면용). 지금(12-10)은 이 함수를 부르는 화면이 없다 —
 * 사용자 화면의 지원금 수 · 추천 · 예시는 getSupportShowcase · getAppSupportOverview · 홈(loadMidlifeSupportPrograms)이 맡고,
 * 거기서 마감 지난 제도를 뺀다. 목록 화면을 다시 살리면: 추천순(기본)만 마감 지난 것을 빼고,
 * 최신순 등 사용자가 직접 찾아보는 정렬은 끝난 제도도 보이게 둔다(다음 회차 확인용).
 *
 * Career Profile(또는 비회원의 최근 검사 신호)이 있으면 결과에 Eligibility 매칭 등급을 함께 붙여 반환한다
 * — 없으면 match는 undefined로 순수 목록만 내려간다.
 */
export async function searchSupportPrograms(params: SupportSearchParams): Promise<SupportSearchView> {
  const repo = getSupportProgramRepository();
  // 추천순(기본)일 때는 신청 마감일이 지난 제도를 뺀다(마감일 없는 건 그대로, 12-10).
  const recommended = params.sort === "recommended" || !params.sort;
  const result = await repo.search({ minCareerRelevanceScore: CAREER_RELEVANCE_THRESHOLD, notEnded: recommended || undefined, ...params });

  const profile = await resolveSupportMatchProfile(params.userId, params.anonymousId);
  let items: SupportProgramWithMatch[] = result.items;
  if (profile) {
    const detailByProgramId = await evaluateSupportEligibilityBatch(result.items, profile);
    items = result.items.map((program) => ({ ...program, match: detailByProgramId.get(program.id) ?? null }));
    if (recommended) {
      items = [...items].sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
    }
  }

  return { items, total: result.total, page: result.page, pageSize: result.pageSize };
}

export interface SupportResultCategoryGroup {
  category: SupportCategory;
  label: string;
  items: Array<{ program: SupportProgram; matchResult: MatchResult }>;
}

export interface SupportResultView {
  sessionId: string;
  gradeCounts: Record<SupportEligibilityGrade, number>;
  totalCount: number;
  categories: SupportResultCategoryGroup[];
  /** 나를 채용한 회사가 활용할 수 있는 고용지원 (기업 대상 제도, 참고 안내) */
  employerPrograms: SupportProgram[];
}

/** 회원(또는 비회원 번호)의 마지막으로 끝낸 지원금 진단. 시작 시각이 늦은 것이 마지막이다(저장소마다 순서가 달라 직접 정렬). */
export async function findLatestCompletedSupportSession(owner: {
  userId?: string;
  anonymousId?: string;
}): Promise<SupportAssessmentSession | undefined> {
  if (!owner.userId && !owner.anonymousId) return undefined;
  const sessions = await getSupportAssessmentSessionRepository().findAll(
    owner.userId ? { userId: owner.userId, status: "completed" } : { anonymousId: owner.anonymousId, status: "completed" },
  );
  return [...sessions].sort((a, b) => (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0))[0];
}

/**
 * 한 진단의 답으로 지금 계산한 매칭(위 50건)을 화면이 쓰는 MatchResult 모양으로.
 * 저장본(match_results)이 아니라 계산한 것이라 id 는 "live:" 로 시작하고 computedAt 은 지금이다.
 */
export async function computeSupportMatchResults(
  session: Pick<SupportAssessmentSession, "userId" | "anonymousId" | "answers">,
  now: Date = new Date(),
): Promise<Array<{ program: SupportProgram; matchResult: MatchResult }>> {
  const sourceId = session.userId ?? session.anonymousId ?? "";
  const matches = await computeSupportMatches(session.answers ?? {}, now);
  const computedAt = now.toISOString();
  return matches.slice(0, SUPPORT_RESULT_LIMIT).map(({ program, detail }) => ({
    program,
    matchResult: {
      id: `live:${program.id}`,
      sourceType: "user",
      sourceId,
      userId: session.userId,
      anonymousId: session.userId ? undefined : session.anonymousId,
      targetType: "support_program",
      targetId: program.id,
      score: detail.score,
      grade: detail.grade,
      reasons: detail.reasons,
      detail: {
        matchedConditions: detail.matchedConditions,
        missingConditions: detail.missingConditions,
        checkRequiredConditions: detail.checkRequiredConditions,
      },
      engineVersion: "SUPPORT_ELIGIBILITY_V1",
      computedAt,
    },
  }));
}

/**
 * 지금 유효한 지원금 매칭 결과 — 마지막으로 끝낸 진단의 답으로 지금 다시 계산한 것(12-10).
 * 예전에는 진단 때 저장한 match_results 를 읽어, 등급 기준 · 지원금이 바뀌어도 옛 결과가 남았다.
 * 마이페이지 건수와 결과 화면이 같은 계산을 쓴다.
 */
export async function findCurrentSupportMatchResults(source: { userId?: string; anonymousId?: string }): Promise<MatchResult[]> {
  const session = await findLatestCompletedSupportSession(source);
  if (!session) return [];
  return (await computeSupportMatchResults(session)).map((m) => m.matchResult);
}

/**
 * /benefits/result/[sessionId] 결과 페이지용 뷰 모델.
 * 그 진단의 답으로 지금 지원금에 등급을 다시 매겨(computeSupportMatches) 분야별로 묶는다 — 묶기는 앱과 같은 함수(groupSupportMatches).
 * 아직 끝내지 않은 진단 주소면 그 사람이 마지막으로 끝낸 진단으로 보인다.
 */
export async function getSupportResultView(sessionId: string): Promise<SupportResultView | null> {
  const session = await getSupportAssessmentSessionRepository().findById(sessionId);
  if (!session) return null;

  const empty: SupportResultView = { sessionId, gradeCounts: { HIGH: 0, MEDIUM: 0, CHECK_REQUIRED: 0, LOW: 0 }, totalCount: 0, categories: [], employerPrograms: [] };
  if (!(session.userId ?? session.anonymousId)) return empty;

  const now = new Date();
  const basis =
    session.status === "completed" ? session : await findLatestCompletedSupportSession({ userId: session.userId, anonymousId: session.anonymousId });
  const [matched, catalog] = await Promise.all([basis ? computeSupportMatchResults(basis, now) : [], getSupportMatchCatalog()]);
  const grouped = groupSupportMatches(
    matched.map((m) => m.matchResult),
    matched.map((m) => m.program),
  );

  // "나를 채용한 회사가 받을 수 있는 고용지원" - 기업 대상 취업 관련 제도 상위 5건 (참고 안내용, 마감 지난 것 빼고)
  const employerPrograms = catalog.programs
    .filter((p) => p.isActive !== false && (p.audience === "business" || p.audience === "both") && !isSupportEnded(p, now))
    .filter((p) => (p.careerRelevanceScore ?? 0) >= 30)
    .sort((a, b) => (b.careerRelevanceScore ?? 0) - (a.careerRelevanceScore ?? 0))
    .slice(0, 5);

  return { sessionId, ...grouped, employerPrograms };
}

export interface SupportShowcaseCategory {
  category: SupportCategory;
  label: string;
  programs: Pick<SupportProgram, "id" | "title" | "organization" | "summary" | "supportAmountText">[];
}

export interface SupportShowcase {
  /** 지금 찾아볼 수 있는(활성 · 취업 관련) 지원제도 수. */
  totalCount: number;
  categories: SupportShowcaseCategory[];
}

const SHOWCASE_CATEGORIES: SupportCategory[] = ["employment", "training", "living"];

/**
 * /benefits 소개 화면의 "분야별 대표 지원제도" 구역. 읽기만 한다(조회 기록을 남기지 않는다).
 * 개수는 결과 화면과 같은 기준(활성 · 취업 관련도 기준 이상 · 신청 마감 안 지남), 카드는 분야마다 개인 대상 최신 6개.
 * 마감일이 없는 제도와 오늘 마감인 제도는 센다(마감일은 그날 23:59:59 KST 로 저장된다, 12-10).
 */
export async function getSupportShowcase(): Promise<SupportShowcase> {
  const repo = getSupportProgramRepository();
  const base = { minCareerRelevanceScore: CAREER_RELEVANCE_THRESHOLD, notEnded: true, sort: "latest" as const };
  const [all, ...perCategory] = await Promise.all([
    repo.search({ ...base, pageSize: 1 }),
    ...SHOWCASE_CATEGORIES.map((category) => repo.search({ ...base, category, pageSize: 20 })),
  ]);
  return {
    totalCount: all.total,
    categories: SHOWCASE_CATEGORIES.map((category, i) => ({
      category,
      label: SUPPORT_CATEGORY_LABELS[category] ?? category,
      programs: perCategory[i].items
        .filter((p) => (p.audience ?? "personal") !== "business")
        .slice(0, 6)
        .map(({ id, title, organization, summary, supportAmountText }) => ({ id, title, organization, summary, supportAmountText })),
    })).filter((c) => c.programs.length > 0),
  };
}
