import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/session";
import { getSupportProgramRepository } from "@/lib/repositories";
import { getUserSupportBookmarkIdsAction } from "@/features/support/support-actions";
import { computeSupportMatchResults, findLatestCompletedSupportSession } from "./support-search.service";
import { CAREER_RELEVANCE_THRESHOLD } from "@/lib/support/career-relevance";
import { guessRegionFromText, labelOrganization, REGION_LABELS } from "@/lib/labels";
import { resolveOrganizationLogo } from "@/lib/support/organization-logo";
import { dropLowGrade, kstMonthDay, matchedReasonLine, supportPeriodLabel, supportRegionText } from "@/lib/app-shell/support-view";
import { groupSupportMatches, topSupportMatches, type SupportResultGroups } from "@/lib/app-shell/support-result";
import type {
  MatchReasonDetail,
  SupportAssessmentAnswers,
  SupportAssessmentSession,
  SupportCategory,
  SupportEligibilityGrade,
  SupportProgram,
} from "@/types";
import type { AppSupportResult } from "@/features/app-ui/app-support";
import { stripUnconsentedSensitiveTraits } from "@/lib/support/sensitive-consent";

/*
  앱 지원금 탭(확정안 support.tsx, 12/9 8차)에 쓰는 읽기 전용 조회. 웹 /benefits 는 쓰지 않는다.
  - totalCount: "지원제도 690개 가운데" 의 수. 웹 소개 · 결과와 같은 기준(활성 · 취업 관련도 기준 이상 · 신청 마감 안 지남, 12-10)
  - examples: 로그인 전 소개의 "분야별 지원제도 예시" 세 장. 분야(취업 · 교육훈련 · 생활)마다 개인 대상 최신 한 장
*/
export interface AppSupportOverview {
  totalCount: number;
  examples: SupportProgram[];
}

const EXAMPLE_CATEGORIES: SupportCategory[] = ["employment", "training", "living"];

export async function getAppSupportOverview({ withExamples }: { withExamples: boolean }): Promise<AppSupportOverview> {
  const repo = getSupportProgramRepository();
  // 마감 지난 제도는 세지도 예시로 보이지도 않는다(마감일 없는 것 · 오늘 마감은 그대로).
  const base = { minCareerRelevanceScore: CAREER_RELEVANCE_THRESHOLD, notEnded: true, sort: "latest" as const };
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
  /** okNames 뒤에 붙는 말(" 조건이 맞아요" · " 조건이 맞고, 답하신 대상에 해당할 수 있어요" · 이름 없이 "답하신 대상에 해당할 수 있어요"). 웹 카드와 같다 */
  okTail?: string;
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

function toOkLine(reasons: MatchReasonDetail[] | undefined): Pick<AppSupportCard, "okNames" | "okTail"> {
  const line = matchedReasonLine(reasons);
  return { okNames: line.names, okTail: line.tail };
}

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
    ...(match ? toOkLine(match.reasons) : { okNames: [] }),
  };
}

/**
 * 앱 결과 묶음. 웹 getSupportResultView 와 같은 계산(그 진단 답으로 지금 지원금에 등급을 다시 매김, 12-10) · 같은 묶기(groupSupportMatches).
 * 제도는 결과 계산에 쓴 가벼운 지원금 목록(10분 캐시)에서 바로 가져와 따로 읽지 않는다.
 */
export async function getAppSupportResultGroups(
  session: Pick<SupportAssessmentSession, "userId" | "anonymousId" | "answers">,
): Promise<SupportResultGroups<AppSupportCardSource>> {
  if (!(session.userId ?? session.anonymousId)) {
    return { gradeCounts: { HIGH: 0, MEDIUM: 0, CHECK_REQUIRED: 0, LOW: 0 }, totalCount: 0, categories: [] };
  }
  const matched = await computeSupportMatchResults(session);
  return groupSupportMatches(
    matched.map((m) => m.matchResult),
    matched.map((m) => m.program),
  );
}

/**
 * 앱 홈 지원금 카드(12/14): 마지막 지원금 찾기 결과에서 가능성 높음 → 있음 차례로 몇 장. "확인 필요"는 해당하지 않을 수 있어 홈에 올리지 않는다.
 * 지원금 찾기를 한 적이 없으면 null, 했지만 맞는 제도가 없으면 빈 배열.
 */
export async function getHomeSupportCards(userId: string, limit = 4): Promise<AppSupportCard[] | null> {
  const latest = await findLatestCompletedSupportSession({ userId });
  if (!latest) return null;
  const { categories } = await getAppSupportResultGroups(latest);
  const items = categories.flatMap((c) => c.items).sort((a, b) => b.matchResult.score - a.matchResult.score);
  const now = new Date();
  return (["HIGH", "MEDIUM"] as const)
    .flatMap((grade) => items.filter((i) => i.matchResult.grade === grade))
    .slice(0, limit)
    .map(({ program, matchResult }) => toAppSupportCard(program, now, matchResult));
}

/**
 * 앱 지원금 탭 한 화면 분량. 회원은 계정, 손님은 이 기기 비회원 번호(쿠키)로 마지막으로 마친 지원금 찾기를 찾고,
 * 있으면 웹 결과 화면과 같은 계산(getAppSupportResultGroups)으로 결과를, 없으면 소개(예시 카드)를 그린다.
 */
export async function loadAppSupport() {
  const user = await getCurrentUser();
  const anonymousId = user ? undefined : (await cookies()).get("baro_anonymous_id")?.value;
  const owner = user ? { userId: user.id } : anonymousId ? { anonymousId } : null;
  const latest = owner ? await findLatestCompletedSupportSession(owner).catch(() => undefined) : undefined;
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
    // 지난 답을 미리 채울 때도 따로 동의 없이 남은 장애 항목은 빼고 보여 준다(다시 고르면 동의 창)
    lastAnswers: stripUnconsentedSensitiveTraits((latest?.answers ?? {}) as SupportAssessmentAnswers),
  };
}
