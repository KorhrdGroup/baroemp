import "server-only";
import { unstable_cache } from "next/cache";
import { findCareerProfileByUserId, getCareerRequirementRepository, getJobRepository } from "@/lib/repositories";
import { extractJobRequirements } from "@/lib/career-gap/requirement-normalizer";
import { isUsingMockJobProvider } from "@/features/jobs/providers";
import { compareUserToJobRequirements } from "./job-requirement-comparison.service";
import { labelQualification } from "@/lib/labels";
import { findJobCategoryGroup, type JobCategoryGroup } from "@/lib/jobs/job-category-groups";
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
import { relatedCerts } from "@/lib/jobs/related-certs";
import type { Job } from "@/types";

const PERIOD_DAYS = 90;
/** 표본 공고 수(시장 통계 엔진은 1,000건). 직종 코드별로 하루 저장해 두므로 상세를 열 때마다 세지 않는다. */
const SAMPLE_LIMIT = 300;
/** 직종 통계를 저장해 두는 시간(초). 공고는 하루 몇 번 들어오지만 90일 비율은 하루 사이 거의 안 바뀐다 */
const MARKET_CACHE_SECONDS = 24 * 60 * 60;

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

  // 공고 job_category 는 워크넷 6자리 코드(550102) — 묶음(care_worker 등)으로 바꿔 직종 이름 · 단추를 고른다(12-11)
  const group = findJobCategoryGroup(job.jobCategory);
  const market = await buildMarket(group).catch(() => null);
  const main = qualifications[0]?.name ?? market?.rows[0]?.name;
  return { category: job.jobCategory ?? null, qualifications, market, link: insightLink(group?.key, main), certs: relatedCerts(job.title, group?.key) };
}

async function buildMarket(group: JobCategoryGroup | undefined): Promise<InsightMarket | null> {
  // 묶음에 없는 직종은 이름을 보여 줄 수 없어 통계 칸을 숨긴다. 화면이 "같은 {묶음 이름} 공고"라 표본도 묶음 전체(앞자리)로 센다
  if (!group || group.prefixes.length === 0) return null;
  const { key: groupKey, label: categoryName } = group;

  // 개발 서버는 예시 공고가 직종마다 1~2건뿐이라 통계가 안 나온다. 카드 모양을 보도록 예시 숫자를 쓰고 화면에 밝힌다.
  if (isUsingMockJobProvider()) {
    const ex = EXAMPLE_MARKET[groupKey];
    const rows = ex ? visibleMarketRows(ex.rows) : [];
    return rows.length ? { categoryName, periodDays: PERIOD_DAYS, sampleSize: ex!.sampleSize, rows, isExample: true } : null;
  }

  const counted = await countMarketCached(groupKey, group.prefixes);
  return counted ? { categoryName, periodDays: PERIOD_DAYS, ...counted, isExample: false } : null;
}

/** 같은 직종 코드의 최근 공고에서 필수 · 우대 자격 비율을 센다. 표본이 모자라거나 보일 줄이 없으면 null */
async function countMarket(groupKey: string, prefixes: string[]): Promise<{ sampleSize: number; rows: InsightMarket["rows"] } | null> {
  const requirements = (await getCareerRequirementRepository().findAll({ status: "active" })).filter((r) =>
    INSIGHT_REQUIREMENT_CATEGORIES.has(r.category),
  );
  const names = new Map(requirements.map((r) => [r.id, r.name]));
  const postedSince = new Date(Date.now() - PERIOD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const sample = await getJobRepository().findMarketSample({ jobCategory: groupKey, categoryPrefixes: prefixes, postedSince, limit: SAMPLE_LIMIT });
  if (sample.length < INSIGHT_MIN_SAMPLE) return null;
  const rows = tallyCategoryQualifications(
    sample.map((j) => extractJobRequirements(j, requirements).map((e) => ({ requirementId: e.requirementId, level: e.requirementLevel }))),
    names,
  );
  return rows.length ? { sampleSize: sample.length, rows } : null;
}

/** 직종 묶음별로 하루 저장(인자가 저장 열쇠에 들어간다). 실패는 저장하지 않고 그대로 던진다 — 부르는 쪽이 통계 없이 보여 준다 */
const countMarketCached = unstable_cache(countMarket, ["job-insight-market-v2"], { revalidate: MARKET_CACHE_SECONDS });
