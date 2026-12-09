import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/session";
import { getSupportAssessmentSessionRepository, getSupportProgramRepository } from "@/lib/repositories";
import { getUserSupportBookmarkIdsAction } from "@/features/support/support-actions";
import { findCurrentSupportMatchResults } from "./support-search.service";
import { CAREER_RELEVANCE_THRESHOLD } from "@/lib/support/career-relevance";
import { isSupabaseMode } from "@/lib/data/mode";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { throwDataSourceError } from "@/lib/data/errors";
import { guessRegionFromText, labelOrganization, REGION_LABELS } from "@/lib/labels";
import { resolveOrganizationLogo } from "@/lib/support/organization-logo";
import { dropLowGrade, kstMonthDay, matchedReasonNames, supportPeriodLabel, supportRegionText } from "@/lib/app-shell/support-view";
import { chunkIds, groupSupportMatches, topSupportMatches, type SupportResultGroups } from "@/lib/app-shell/support-result";
import type {
  MatchReasonDetail,
  SupportAssessmentAnswers,
  SupportAssessmentSession,
  SupportCategory,
  SupportEligibilityGrade,
  SupportProgram,
} from "@/types";
import type { AppSupportResult } from "@/features/app-ui/app-support";

/*
  앱 지원금 탭(확정안 support.tsx, 12/9 8차)에 쓰는 읽기 전용 조회. 웹 /benefits 는 쓰지 않는다.
  - totalCount: "지원제도 690개 가운데" 의 수. 웹 소개 · 결과와 같은 기준(활성 · 취업 관련도 기준 이상)
  - examples: 로그인 전 소개의 "분야별 지원제도 예시" 세 장. 분야(취업 · 교육훈련 · 생활)마다 개인 대상 최신 한 장
*/
export interface AppSupportOverview {
  totalCount: number;
  examples: SupportProgram[];
}

const EXAMPLE_CATEGORIES: SupportCategory[] = ["employment", "training", "living"];

export async function getAppSupportOverview({ withExamples }: { withExamples: boolean }): Promise<AppSupportOverview> {
  const repo = getSupportProgramRepository();
  const base = { minCareerRelevanceScore: CAREER_RELEVANCE_THRESHOLD, sort: "latest" as const };
  const [all, ...perCategory] = await Promise.all([
    repo.search({ ...base, pageSize: 1 }),
    ...(withExamples ? EXAMPLE_CATEGORIES.map((category) => repo.search({ ...base, category, pageSize: 10 })) : []),
  ]);
  const examples = perCategory
    .map((r) => r.items.find((p) => (p.audience ?? "personal") !== "business"))
    .filter((p): p is SupportProgram => Boolean(p));
  return { totalCount: all.total, examples };
}

/** 앱 지원제도 카드 한 장에 필요한 것만(상세 원문은 싣지 않는다). */
export interface AppSupportCard {
  id: string;
  title: string;
  orgName: string;
  /** 중앙부처 로고(있을 때만) */
  logo?: string;
  region?: string;
  amount?: string;
  /** "12.31 마감" · 원문 · "상시" */
  period: string;
  category: string;
  /** 지원금 찾기 결과일 때만 */
  grade?: SupportEligibilityGrade;
  /** "나이 · 취업 상태 조건이 맞아요" 의 조건 이름들 */
  okNames: string[];
}

/** 카드 한 장을 그리는 데 쓰는 제도 칸(결과 조회는 이 칸만 읽는다). */
export type AppSupportCardSource = Pick<
  SupportProgram,
  | "id"
  | "title"
  | "organization"
  | "organizationName"
  | "regionScope"
  | "supportAmountText"
  | "applicationPeriod"
  | "applicationEndAt"
  | "category"
  | "audience"
>;

export function toAppSupportCard(
  program: AppSupportCardSource,
  now: Date,
  match?: { grade?: string; reasons?: MatchReasonDetail[] },
): AppSupportCard {
  const organization = program.organizationName ?? program.organization;
  const scope = program.regionScope;
  return {
    id: program.id,
    title: program.title,
    orgName: labelOrganization(organization),
    logo: resolveOrganizationLogo(organization),
    region: supportRegionText(scope, scope ? REGION_LABELS[scope as keyof typeof REGION_LABELS] : undefined, guessRegionFromText(organization)),
    amount: program.supportAmountText,
    period: supportPeriodLabel(program.applicationPeriod, program.applicationEndAt, now),
    category: program.category,
    grade: match ? ((match.grade ?? "CHECK_REQUIRED") as SupportEligibilityGrade) : undefined,
    okNames: match ? matchedReasonNames(match.reasons) : [],
  };
}

/* 결과 조회에 읽는 열(카드 한 장 분량). 웹 결과처럼 select("*") 로 상세 원문 · 원본 응답까지 읽지 않는다 */
const CARD_COLUMNS =
  "id, title, organization, organization_name, region_scope, support_amount_text, application_period, application_end_at, category, audience";
/* .in("id", …) 한 번에 넣는 번호 수. uuid 150개 ≈ 5.5KB 라 주소 길이 한도 안이다 */
const ID_CHUNK = 150;

function mapCardRow(row: Record<string, unknown>): AppSupportCardSource {
  const text = (v: unknown) => (v === null || v === undefined ? undefined : String(v));
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    organization: String(row.organization ?? row.organization_name ?? ""),
    organizationName: text(row.organization_name),
    regionScope: text(row.region_scope),
    supportAmountText: text(row.support_amount_text),
    applicationPeriod: text(row.application_period),
    applicationEndAt: text(row.application_end_at),
    category: (row.category as SupportCategory | null) ?? "other",
    audience: (row.audience as AppSupportCardSource["audience"] | null) ?? "personal",
  };
}

/**
 * 매칭된 제도만 번호로 읽는다(카드에 쓰는 열만). 웹 결과(getSupportResultView)가 쓰는
 * findAll({ activeOnly: true, minCareerRelevanceScore }) 과 같은 조건(활성 · 게시 · 관련도 기준 이상)을 그대로 건다.
 */
export async function fetchSupportCardsByIds(ids: string[]): Promise<AppSupportCardSource[]> {
  if (ids.length === 0) return [];
  const client = isSupabaseMode() ? createAdminSupabaseClient() : null;
  if (!client) {
    // 목업 모드(개발 · 시험): 저장소의 같은 조건 조회에서 번호로 거른다
    const wanted = new Set(ids);
    const all = await getSupportProgramRepository().findAll({ activeOnly: true, minCareerRelevanceScore: CAREER_RELEVANCE_THRESHOLD });
    return all.filter((p) => wanted.has(p.id));
  }
  const pages = await Promise.all(
    chunkIds(ids, ID_CHUNK).map(async (chunk) => {
      const result = await client
        .from("support_programs")
        .select(CARD_COLUMNS)
        .in("id", chunk)
        .eq("is_active", true)
        .eq("status", "published")
        .gte("career_relevance_score", CAREER_RELEVANCE_THRESHOLD);
      if (result.error) throwDataSourceError("AppSupport.fetchSupportCardsByIds", result.error);
      return ((result.data ?? []) as Record<string, unknown>[]).map(mapCardRow);
    }),
  );
  return pages.flat();
}

/**
 * 앱 결과 묶음. 웹 getSupportResultView 와 같은 매칭(마지막 진단 뒤 계산분) · 같은 묶기(groupSupportMatches)이고,
 * 다른 것은 제도를 읽는 범위뿐이다(매칭된 것만 · 카드 열만). fetchCards 는 시험에서 바꿔 끼운다.
 */
export async function getAppSupportResultGroups(
  session: Pick<SupportAssessmentSession, "userId" | "anonymousId">,
  fetchCards: (ids: string[]) => Promise<AppSupportCardSource[]> = fetchSupportCardsByIds,
): Promise<SupportResultGroups<AppSupportCardSource>> {
  if (!(session.userId ?? session.anonymousId)) {
    return { gradeCounts: { HIGH: 0, MEDIUM: 0, CHECK_REQUIRED: 0, LOW: 0 }, totalCount: 0, categories: [] };
  }
  const matchResults = await findCurrentSupportMatchResults({ userId: session.userId, anonymousId: session.anonymousId });
  const programs = await fetchCards([...new Set(matchResults.map((m) => m.targetId))]);
  return groupSupportMatches(matchResults, programs);
}

/**
 * 앱 지원금 탭 한 화면 분량. 회원은 계정, 손님은 이 기기 비회원 번호(쿠키)로 마지막으로 마친 지원금 찾기를 찾고,
 * 있으면 웹 결과 화면과 같은 계산(getAppSupportResultGroups)으로 결과를, 없으면 소개(예시 카드)를 그린다.
 */
export async function loadAppSupport() {
  const user = await getCurrentUser();
  const anonymousId = user ? undefined : (await cookies()).get("baro_anonymous_id")?.value;
  const owner = user ? { userId: user.id } : anonymousId ? { anonymousId } : null;
  const latest = owner
    ? (await getSupportAssessmentSessionRepository().findAll({ ...owner, status: "completed" }).catch(() => []))[0]
    : undefined;
  const [view, overview, bookmarkedIds] = await Promise.all([
    latest ? getAppSupportResultGroups(latest).catch(() => null) : null,
    getAppSupportOverview({ withExamples: !latest }).catch(() => ({ totalCount: 0, examples: [] as SupportProgram[] })),
    user ? getUserSupportBookmarkIdsAction().catch(() => [] as string[]) : ([] as string[]),
  ]);
  const now = new Date();

  // 앱 결과는 확정안 세 칸(높음 · 있음 · 확인 필요)만 — LOW 카드는 빼고 묶음을 다시 많은 차례로(12/9). 노출 기록도 보이는 카드로
  const shownCategories = view
    ? dropLowGrade(
        view.categories.map((c) => ({
          ...c,
          items: c.items.map((i) => ({ ...i, grade: ((i.matchResult.grade as SupportEligibilityGrade | undefined) ?? "CHECK_REQUIRED") })),
        })),
      )
    : [];
  const result: AppSupportResult | null =
    latest && view
      ? {
          sessionId: latest.id,
          gradeCounts: view.gradeCounts,
          totalCount: view.totalCount,
          groups: shownCategories.map((c) => ({
            category: c.category,
            label: c.label,
            items: c.items.map(({ program, matchResult }) => {
              const card = toAppSupportCard(program, now, matchResult);
              return { ...card, grade: card.grade ?? "CHECK_REQUIRED" };
            }),
          })),
          tracked: topSupportMatches(shownCategories),
        }
      : null;

  return {
    signedIn: Boolean(user),
    name: user?.name || undefined,
    totalCount: overview.totalCount,
    asOf: kstMonthDay(now),
    result,
    examples: overview.examples.map((p) => toAppSupportCard(p, now)),
    bookmarkedIds,
    lastAnswers: (latest?.answers ?? {}) as SupportAssessmentAnswers,
  };
}
