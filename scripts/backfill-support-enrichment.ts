/**
 * 이미 들어 있는 지원금(support_programs)에 매칭용 칸을 원문 규칙으로 채운다.
 *   대상 연령대(target_age_groups) · 지역(target_regions) · 관련 직종(related_job_categories) · 태그(tags) ·
 *   신청 시작/마감(application_start_at / application_end_at)
 *
 * 12-09 전수조사: 운영 10,972건 모두 이 칸들이 비어 매칭 엔진이 어떤 지원금에도 점수를 못 줬다.
 * 동기화 코드(support-sync.service → applySupportEnrichment)는 고쳤고, 이 스크립트는 DB 에 이미 있는
 * 원문(제목 · 요약 · 지원대상 · 신청기한 · 분류 · 지역 · supportConditions 나이)으로 같은 규칙을 다시 계산한다.
 * 외부 API 는 부르지 않는다.
 *
 * - 기본은 dry-run: 바뀔 건수 · 칸별 분포 · 샘플 · 페르소나별 "점수 줄 수 있는 지원금" 수(전/후)만 찍는다. 쓰지 않는다.
 * - --apply 일 때만 쓴다. 바뀌는 칸만 행마다 update(동시 8개). 이미 값이 있는 칸은 지킨다
 *   (배열은 비어 있을 때만 채우고, 태그는 합치고, 날짜는 null 일 때만 채운다) → 몇 번 돌려도 같다.
 * - --limit=N 으로 앞에서 N건만(시험용).
 *
 * 실행: npx tsx --env-file-if-exists=.env.local scripts/backfill-support-enrichment.ts [--apply] [--limit=100]
 */
import { createClient } from "@supabase/supabase-js";
import type { AgeGroup, CareerProfile, Region, SupportProgram } from "../src/types";
import { SimpleRuleBasedMatchingEngine } from "../src/lib/matching/engine";
import { deriveSupportEnrichment } from "../src/lib/support/support-enrichment";
import { canScoreForProfile, isOpenForProfile, type SupportMatchCriteria } from "../src/lib/support/match-candidates";
import { CAREER_RELEVANCE_THRESHOLD } from "../src/lib/support/career-relevance";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 필요하다.");
const supabase = createClient(url, key, { auth: { persistSession: false } });

const APPLY = process.argv.includes("--apply");
const LIMIT = Number(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 0) || undefined;
const PAGE = 1000;
const CONCURRENCY = 8;

const COLUMNS =
  "id,title,summary,target_description,application_period,category,region_scope,audience,status,is_active," +
  "career_relevance_score,target_age_min,target_age_max,target_age_groups,target_regions,related_job_categories,tags," +
  "application_start_at,application_end_at,created_at";

interface Row {
  id: string;
  title: string;
  summary: string | null;
  target_description: string | null;
  application_period: string | null;
  category: string | null;
  region_scope: string | null;
  audience: string | null;
  status: string;
  is_active: boolean;
  career_relevance_score: number | null;
  target_age_min: number | null;
  target_age_max: number | null;
  target_age_groups: AgeGroup[] | null;
  target_regions: Region[] | null;
  related_job_categories: string[] | null;
  tags: string[] | null;
  application_start_at: string | null;
  application_end_at: string | null;
  created_at: string | null;
}

type Patch = Partial<
  Pick<Row, "target_age_groups" | "target_regions" | "related_job_categories" | "tags" | "application_start_at" | "application_end_at">
>;

const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** 이미 값이 있는 칸은 지키고 빈 칸만 채운다(태그는 합친다). 바뀌는 칸만 돌려준다. */
function computePatch(row: Row): Patch {
  const derived = deriveSupportEnrichment({
    title: row.title,
    summary: opt(row.summary),
    targetDescription: opt(row.target_description),
    applicationPeriod: opt(row.application_period),
    category: opt(row.category),
    regionScope: opt(row.region_scope),
    targetAgeMin: opt(row.target_age_min),
    targetAgeMax: opt(row.target_age_max),
  });
  const patch: Patch = {};
  const ageGroups = row.target_age_groups ?? [];
  if (ageGroups.length === 0 && derived.targetAgeGroups.length > 0) patch.target_age_groups = derived.targetAgeGroups;
  const regions = row.target_regions ?? [];
  if (regions.length === 0 && derived.targetRegions.length > 0) patch.target_regions = derived.targetRegions;
  const jobs = row.related_job_categories ?? [];
  if (jobs.length === 0 && derived.relatedJobCategories.length > 0) patch.related_job_categories = derived.relatedJobCategories;
  const tags = row.tags ?? [];
  const mergedTags = [...new Set([...tags, ...derived.tags])];
  if (!sameList(tags, mergedTags)) patch.tags = mergedTags;
  if (!row.application_start_at && derived.applicationStartAt) patch.application_start_at = derived.applicationStartAt;
  if (!row.application_end_at && derived.applicationEndAt) patch.application_end_at = derived.applicationEndAt;
  return patch;
}

function toProgram(row: Row, patch: Patch = {}): SupportProgram {
  const merged = { ...row, ...patch };
  return {
    id: row.id,
    title: row.title,
    organization: "",
    summary: "",
    description: "",
    category: row.category ?? "other",
    supportType: "other",
    targetConditions: [],
    targetAgeGroups: merged.target_age_groups ?? [],
    targetRegions: merged.target_regions ?? [],
    relatedJobCategories: merged.related_job_categories ?? [],
    tags: merged.tags ?? [],
    regionScope: opt(row.region_scope),
    audience: (row.audience as SupportProgram["audience"]) ?? "personal",
    applicationEndAt: opt(merged.application_end_at),
    careerRelevanceScore: row.career_relevance_score ?? 0,
    status: row.status as SupportProgram["status"],
    isActive: row.is_active,
    createdAt: "",
    updatedAt: "",
  };
}

/** 회원 상세 "맞는 지원금" 후보 조건으로 몇 건이 걸리는지(전/후). 개인정보 없는 가상 회원. */
const PERSONAS: Array<{ name: string; criteria: SupportMatchCriteria }> = [
  { name: "50대 · 서울 · 재취업/중장년", criteria: { ageGroup: "50s", region: "seoul", desiredJobCategories: ["office_admin"], interestTags: ["중장년", "재취업"] } },
  { name: "60대 · 전남 · 요양보호사", criteria: { ageGroup: "60s", region: "jeonnam", desiredJobCategories: ["care_worker"], interestTags: ["중장년", "복지관심"] } },
  { name: "30대 · 경기 · 태그 없음", criteria: { ageGroup: "30s", region: "gyeonggi", desiredJobCategories: [], interestTags: [] } },
  { name: "40대 · 부산 · 운전배송", criteria: { ageGroup: "40s", region: "busan", desiredJobCategories: ["logistics_driver"], interestTags: ["운전배송관심"] } },
];

async function readAll(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const to = LIMIT ? Math.min(from + PAGE, LIMIT) - 1 : from + PAGE - 1;
    if (LIMIT && from >= LIMIT) break;
    const { data, error } = await supabase.from("support_programs").select(COLUMNS).order("id").range(from, to);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as unknown as Row[]));
    if (data.length < to - from + 1) break;
  }
  return rows;
}

function countBy(values: string[]): string {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}`)
    .join(" · ");
}

async function main() {
  const rows = await readAll();
  const now = new Date().toISOString();
  console.log(`지원금 ${rows.length}건 읽음${LIMIT ? ` (--limit=${LIMIT})` : ""}`);

  const patches = rows.map((row) => ({ row, patch: computePatch(row) }));
  const changed = patches.filter((p) => Object.keys(p.patch).length > 0);
  const field = (k: keyof Patch) => changed.filter((p) => p.patch[k] !== undefined);

  console.log(`\n바뀔 행 ${changed.length}건`);
  console.log(`  target_age_groups      ${field("target_age_groups").length}건`);
  console.log(`  target_regions         ${field("target_regions").length}건`);
  console.log(`  related_job_categories ${field("related_job_categories").length}건`);
  console.log(`  tags                   ${field("tags").length}건`);
  console.log(`  application_start_at   ${field("application_start_at").length}건`);
  const ends = field("application_end_at");
  const ended = ends.filter((p) => p.patch.application_end_at! < now).length;
  console.log(`  application_end_at     ${ends.length}건 (이미 지난 마감 ${ended} · 앞으로 ${ends.length - ended})`);

  console.log(`\n연령대 분포: ${countBy(field("target_age_groups").flatMap((p) => p.patch.target_age_groups!))}`);
  console.log(`직종 분포: ${countBy(field("related_job_categories").flatMap((p) => p.patch.related_job_categories!))}`);
  console.log(`태그 분포: ${countBy(field("tags").flatMap((p) => p.patch.tags!))}`);

  const relevant = (r: Row) => (r.career_relevance_score ?? 0) >= CAREER_RELEVANCE_THRESHOLD;
  console.log(`\n관련도 ${CAREER_RELEVANCE_THRESHOLD}점 이상(사용자 화면 후보) ${rows.filter(relevant).length}건 중 연령대 채워짐 ${field("target_age_groups").filter((p) => relevant(p.row)).length}건`);

  console.log("\n페르소나별 '맞는 지원금' 후보 수 (전 → 후) — 회원 상세와 같은 조건(지금 신청 가능 · 점수 줄 수 있음 · 관련도 기준)");
  const engine = new SimpleRuleBasedMatchingEngine();
  // 회원 상세(findMatchCandidates)처럼 최신 등록순으로 넘긴다 — 같은 점수면 이 순서가 그대로 남는다.
  const byNewest = [...patches].sort(
    (x, y) => (y.row.created_at ?? "").localeCompare(x.row.created_at ?? "") || x.row.id.localeCompare(y.row.id),
  );
  for (const { name, criteria } of PERSONAS) {
    let before = 0;
    const candidates: SupportProgram[] = [];
    for (const { row, patch } of byNewest) {
      const b = toProgram(row);
      const a = toProgram(row, patch);
      if (isOpenForProfile(b, criteria, now) && canScoreForProfile(b, criteria)) before++;
      if (isOpenForProfile(a, criteria, now) && canScoreForProfile(a, criteria)) candidates.push(a);
    }
    console.log(`  ${name}: ${before} → ${candidates.length}`);
    const profile = { userId: "persona", interestedJobIds: [], ...criteria } as unknown as CareerProfile;
    for (const m of engine.matchSupportProgramsForProfile(profile, candidates, 10)) {
      const p = candidates.find((c) => c.id === m.targetId)!;
      console.log(`      ${m.score}점 [관련도 ${p.careerRelevanceScore}] ${p.title} (${m.reasons.map((r) => r.label).join("·")})`);
    }
  }

  console.log("\n샘플 12건:");
  const step = Math.max(1, Math.floor(changed.length / 12));
  for (let i = 0; i < changed.length && i / step < 12; i += step) {
    const { row, patch } = changed[i];
    console.log(`- ${row.title} | 지원대상: ${(row.target_description ?? "").replace(/\s+/g, " ").slice(0, 70)} | 신청기한: ${row.application_period ?? ""}`);
    console.log(`    → ${JSON.stringify(patch)}`);
  }

  if (!APPLY) {
    console.log("\n(dry-run) 아무것도 쓰지 않았다. --apply 를 붙이면 위 내용을 쓴다.");
    return;
  }

  let done = 0;
  let failed = 0;
  for (let i = 0; i < changed.length; i += CONCURRENCY) {
    const chunk = changed.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      chunk.map(({ row, patch }) => supabase.from("support_programs").update(patch).eq("id", row.id)),
    );
    for (const r of results) {
      if (r.error) {
        failed++;
        console.error("  실패:", r.error.message);
      } else done++;
    }
    if ((i / CONCURRENCY) % 50 === 0) console.log(`  ${done + failed}/${changed.length}`);
  }
  console.log(`\n쓴 행 ${done}건 · 실패 ${failed}건`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
