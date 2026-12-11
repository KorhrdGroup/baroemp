import "server-only";
import { findCareerProfileByUserId, getCareerRequirementRepository, getJobRepository } from "@/lib/repositories";
import { extractJobRequirements } from "@/lib/career-gap/requirement-normalizer";
import { isUsingMockJobProvider } from "@/features/jobs/providers";
import { compareUserToJobRequirements } from "./job-requirement-comparison.service";
import { labelJobCategory, labelQualification } from "@/lib/labels";
import {
  EXAMPLE_MARKET,
  visibleMarketRows,
  INSIGHT_MIN_SAMPLE,
  INSIGHT_REQUIREMENT_CATEGORIES,
  insightLink,
  levelLabel,
  tallyCategoryQualifications,
  type InsightMarket,
  type InsightQualification,
  type JobInsight,
} from "@/lib/jobs/job-insight";
import type { Job } from "@/types";

const PERIOD_DAYS = 90;
/** 상세를 열 때마다 세는 값이라 표본을 줄인다(시장 통계 엔진은 1,000건). 실서버에 붙일 때는 스냅샷 캐시로 옮길 것. */
const SAMPLE_LIMIT = 300;

/**
 * 앱 공고 상세 "이 일자리 합격 준비" 카드 데이터(12/11 시안).
 * - 이 공고가 요구하는 자격 · 면허(공고 글에서 뽑음) + 로그인 회원은 보유 여부
 * - 같은 직종 최근 공고에서 많이 요구한 자격(공고 수가 INSIGHT_MIN_SAMPLE 이상일 때만)
 * - 직종별 연결 단추
 * 어느 하나가 실패해도 카드 전체를 깨지 않는다(통계 없이 · 보유 여부 없이 보여 준다).
 */
export async function buildJobInsight(job: Job, userId: string | null): Promise<JobInsight> {
  const requirements = (await getCareerRequirementRepository().findAll({ status: "active" }).catch(() => [])).filter((r) =>
    INSIGHT_REQUIREMENT_CATEGORIES.has(r.category),
  );
  const names = new Map(requirements.map((r) => [r.id, r.name]));

  const held = new Map<string, boolean | null>();
  let heldCodes = new Set<string>();
  if (userId) {
    const [comparison, profile] = await Promise.all([
      compareUserToJobRequirements(userId, job).catch(() => []),
      findCareerProfileByUserId(userId).catch(() => null),
    ]);
    heldCodes = new Set(profile?.heldQualifications ?? []);
    for (const c of comparison) held.set(c.requirementId, c.userStatus === "SATISFIED" ? true : c.userStatus === "NOT_SATISFIED" ? false : null);
  }

  const qualifications: InsightQualification[] = extractJobRequirements(job, requirements)
    .map((e) => {
      const level = levelLabel(e.requirementLevel);
      const name = names.get(e.requirementId);
      if (!level || !name) return null;
      return { name, level, held: userId ? (held.get(e.requirementId) ?? null) : null };
    })
    .filter((q): q is InsightQualification => Boolean(q));
  // 공고에 구조화된 우대 자격 코드(모집 요강 "우대·필요 자격" 줄)도 넣는다. 글에서 이미 뽑힌 자격과 이름이 겹치면 뺀다.
  for (const code of job.preferredQualifications ?? []) {
    const name = labelQualification(code);
    const core = name.replace(/\s*(자격|\(.*\))\s*$/, "").trim();
    if (qualifications.some((q) => q.name.includes(core) || core.includes(q.name.replace(/\s*자격$/, "")))) continue;
    qualifications.push({ name, level: "우대", held: userId ? heldCodes.has(code) : null });
  }
  qualifications.sort((a, b) => (a.level === b.level ? 0 : a.level === "필수" ? -1 : 1));

  const market = await buildMarket(job, requirements, names).catch(() => null);
  const main = qualifications[0]?.name ?? market?.rows[0]?.name;
  return { category: job.jobCategory ?? null, qualifications, market, link: insightLink(job.jobCategory, main) };
}

async function buildMarket(
  job: Job,
  requirements: Awaited<ReturnType<ReturnType<typeof getCareerRequirementRepository>["findAll"]>>,
  names: Map<string, string>,
): Promise<InsightMarket | null> {
  const category = job.jobCategory;
  const categoryName = category ? labelJobCategory(category) : undefined;
  if (!category || !categoryName) return null;

  // 개발 서버는 예시 공고가 직종마다 1~2건뿐이라 통계가 안 나온다. 카드 모양을 보도록 예시 숫자를 쓰고 화면에 밝힌다.
  if (isUsingMockJobProvider()) {
    const ex = EXAMPLE_MARKET[category];
    const rows = ex ? visibleMarketRows(ex.rows) : [];
    return rows.length ? { categoryName, periodDays: PERIOD_DAYS, sampleSize: ex!.sampleSize, rows, isExample: true } : null;
  }

  const postedSince = new Date(Date.now() - PERIOD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const sample = await getJobRepository().findMarketSample({ jobCategory: category, postedSince, limit: SAMPLE_LIMIT });
  if (sample.length < INSIGHT_MIN_SAMPLE) return null;
  const rows = tallyCategoryQualifications(
    sample.map((j) => extractJobRequirements(j, requirements).map((e) => ({ requirementId: e.requirementId, level: e.requirementLevel }))),
    names,
  );
  return rows.length ? { categoryName, periodDays: PERIOD_DAYS, sampleSize: sample.length, rows, isExample: false } : null;
}
