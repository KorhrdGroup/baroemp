/**
 * "전남광주통합특별시 …" 기관 지원제도의 지역(region_scope · target_regions)을 다시 계산한다(12-10 결정).
 *
 * gov24 원문은 광주광역시와 전라남도를 "전남광주통합특별시" 한 이름으로 보낸다. 운영에는 이 기관 제도 1,034건이
 * 모두 region_scope=jeonnam · target_regions=['jeonnam'] 으로 들어가, 광주 회원에게는 광주 자치구 제도조차 "지역 다름"이었다.
 *
 *   통합 광역 자체 · 광역 단위 기관(교육청 · 도시공사) → target_regions ['gwangju','jeonnam'], region_scope 는 대표값 jeonnam 그대로
 *   광주 자치구(동 · 서 · 남 · 북 · 광산구)와 그 공단        → target_regions ['gwangju'], region_scope gwangju
 *   전남 시 · 군(영암군 · 순천의료원 …)                    → target_regions ['jeonnam'], region_scope jeonnam(그대로)
 *   통합 광역이라도 제목 · 지원대상(target_description)에 한쪽만 받는다는 말이 있으면 그쪽만:
 *     "전남형 · 도내 · 도민 · 전라남도 거주 · 시군" → 전남만,  "광주형 · 광주 거주 · 빛고을 · 광주청년" → 광주만(둘 다 나오면 둘 다)
 * 지역 비교(등급 계산 · 어드민 후보 · 목록 거르기)는 target_regions 를 먼저 본다(lib/support/match-candidates supportRegionStatus).
 *
 * - 기본은 dry-run: 바뀔 건수 · 갈래별 수 · 표본 · 광주/전남 회원이 지역 일치로 받는 제도 수(전/후)만 찍는다. 쓰지 않는다.
 * - --apply 일 때만 쓴다. 기관명이 "전남광주통합특별시"로 시작하는 행 중 값이 달라지는 행만, 그 두 칸만 행마다 update.
 *   계산은 기관명 · 제목 · 지원대상만 보고 늘 같은 값을 내므로 몇 번 돌려도 같다(두 번째부터는 바뀔 행 0건).
 *
 * 실행: npx tsx --env-file=.env.local scripts/recompute-support-region-gwangju-jeonnam.ts [--apply]
 */
import { createClient } from "@supabase/supabase-js";
import type { Region } from "../src/types";
import { mergedJeonnamGwangjuRegions, representativeRegion } from "../src/lib/labels";
import { CAREER_RELEVANCE_THRESHOLD } from "../src/lib/support/career-relevance";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 필요하다.");
const supabase = createClient(url, key, { auth: { persistSession: false } });

const APPLY = process.argv.includes("--apply");
const MERGED = "전남광주통합특별시";
const CONCURRENCY = 8;

interface Row {
  id: string;
  title: string;
  target_description: string | null;
  organization: string | null;
  organization_name: string | null;
  region_scope: string | null;
  target_regions: Region[] | null;
  is_active: boolean;
  status: string;
  audience: string | null;
  career_relevance_score: number | null;
}

interface Patch {
  region_scope?: string;
  target_regions?: Region[];
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const orgOf = (row: Row) => row.organization_name ?? row.organization ?? "";
/** 기관명 + 제목 · 지원대상으로 이 행이 열린 지역(동기화 guessRegionScope · deriveTargetRegions 와 같은 함수). */
const regionsOf = (row: Row) =>
  mergedJeonnamGwangjuRegions(orgOf(row), { title: row.title, targetDescription: row.target_description ?? undefined });

function computePatch(row: Row): Patch {
  const regions = regionsOf(row);
  if (!regions) return {};
  const patch: Patch = {};
  // 전국으로 들어온 행은 건드리지 않는다(이 기관에는 없지만 지키는 쪽으로).
  if (row.region_scope === "national") return patch;
  const scope = representativeRegion(regions);
  if (scope && row.region_scope !== scope) patch.region_scope = scope;
  if (!sameList(row.target_regions ?? [], regions)) patch.target_regions = regions;
  return patch;
}

function kindOf(row: Row): string {
  const regions = regionsOf(row) ?? [];
  return regions.length > 1 ? "광주·전남 둘 다" : regions[0] === "gwangju" ? "광주만" : "전남만";
}

async function readAll(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("support_programs")
      .select("id,title,target_description,organization,organization_name,region_scope,target_regions,is_active,status,audience,career_relevance_score")
      .or(`organization_name.like.${MERGED}*,organization.like.${MERGED}*`)
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as unknown as Row[]));
    if (data.length < 1000) break;
  }
  return rows;
}

/** 사용자 화면에 나오는 제도인지(게시 중 · 사용 중 · 관련도 기준 이상 · 개인). */
const isLive = (row: Row) =>
  row.is_active && row.status === "published" && row.audience !== "business" && (row.career_relevance_score ?? 0) >= CAREER_RELEVANCE_THRESHOLD;

/** 사용자 화면(게시 중 · 관련도 기준 이상 · 개인)에서 이 지역 회원이 "지역 일치"를 받는 제도 수. */
function liveMatches(rows: Array<{ row: Row; patch: Patch }>, region: Region, after: boolean): number {
  return rows.filter(({ row, patch }) => {
    if (!isLive(row)) return false;
    const regions = after ? (patch.target_regions ?? row.target_regions ?? []) : (row.target_regions ?? []);
    const scope = after ? (patch.region_scope ?? row.region_scope) : row.region_scope;
    return regions.length > 0 ? regions.includes(region) : scope === region;
  }).length;
}

async function main() {
  const rows = await readAll();
  console.log(`"${MERGED}" 기관 지원제도 ${rows.length}건 읽음`);

  const all = rows.map((row) => ({ row, patch: computePatch(row) }));
  const changed = all.filter((p) => Object.keys(p.patch).length > 0);

  const kinds = new Map<string, { total: number; changed: number }>();
  for (const { row, patch } of all) {
    const k = kinds.get(kindOf(row)) ?? { total: 0, changed: 0 };
    k.total++;
    if (Object.keys(patch).length > 0) k.changed++;
    kinds.set(kindOf(row), k);
  }
  console.log(`\n바뀔 행 ${changed.length}건 (region_scope ${changed.filter((p) => p.patch.region_scope).length}건 · target_regions ${changed.filter((p) => p.patch.target_regions).length}건)`);
  for (const [kind, { total, changed: n }] of kinds) console.log(`  ${kind}: ${total}건 중 ${n}건 바뀜`);

  console.log("\n사용자 화면 대상(게시 중 · 관련도 기준 이상 · 개인) 중 지역 일치 제도 수 (전 → 후)");
  for (const region of ["gwangju", "jeonnam"] as Region[]) {
    console.log(`  ${region === "gwangju" ? "광주" : "전남"} 회원: ${liveMatches(all, region, false)} → ${liveMatches(all, region, true)}`);
  }

  console.log("\n표본(갈래마다 최대 4건):");
  for (const kind of kinds.keys()) {
    for (const { row, patch } of changed.filter((p) => kindOf(p.row) === kind).slice(0, 4)) {
      console.log(`- [${kind}] ${orgOf(row)} | ${row.title}`);
      console.log(`    ${row.region_scope} ${JSON.stringify(row.target_regions)} → ${JSON.stringify(patch)}`);
    }
  }

  // 기관명으로는 "둘 다"인데 제목 · 지원대상 말로 한쪽으로 좁힌 행(이번에 더한 규칙)
  const narrowed = all.filter(({ row }) => (mergedJeonnamGwangjuRegions(orgOf(row))?.length ?? 0) > 1 && (regionsOf(row)?.length ?? 0) === 1);
  console.log(`\n기관명은 "둘 다"지만 제목 · 지원대상으로 한쪽만 남긴 행 ${narrowed.length}건 (화면 노출 ${narrowed.filter(({ row }) => isLive(row)).length}건)`);
  for (const { row } of narrowed.filter(({ row }) => isLive(row))) console.log(`  - [${kindOf(row)}] ${row.title}`);

  const bothLive = all.filter(({ row }) => kindOf(row) === "광주·전남 둘 다" && isLive(row));
  console.log(`\n"둘 다"로 남은 화면 노출 제도 ${bothLive.length}건:`);
  for (const { row } of bothLive) console.log(`  - ${row.title} | ${orgOf(row)}`);

  if (!APPLY) {
    console.log("\n(dry-run) 아무것도 쓰지 않았다. --apply 를 붙이면 위 내용을 쓴다.");
    return;
  }

  let done = 0;
  let failed = 0;
  for (let i = 0; i < changed.length; i += CONCURRENCY) {
    const chunk = changed.slice(i, i + CONCURRENCY);
    const results = await Promise.all(chunk.map(({ row, patch }) => supabase.from("support_programs").update(patch).eq("id", row.id)));
    for (const r of results) {
      if (r.error) {
        failed++;
        console.error("  실패:", r.error.message);
      } else done++;
    }
  }
  console.log(`\n쓴 행 ${done}건 · 실패 ${failed}건`);
  console.log("화면의 지원금 목록은 10분 캐시라, 바로 보려면 배포 후 다시 열거나 10분 뒤에 본다.");
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
