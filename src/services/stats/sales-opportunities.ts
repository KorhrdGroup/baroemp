import type { RankTableMetric } from "@/lib/stats/metrics";
import { formatValue } from "@/lib/stats/judge";
import type { CertDemandRow } from "./cert-demand.service";

/**
 * 자격증별 영업 기회 표 (통계 > 영업 탭).
 * 회원마다 진단 1위 직업의 필요 자격을 모아
 * 관심 회원(그 자격이 필요한 직업이 1위인 사람) · 영업 대상(그중 아직 없는 사람)을 센다.
 * DB 를 읽지 않는 순수 함수라 테스트에서 바로 부른다.
 */

export interface OpportunityInput {
  requiredQualifications: string[];
  missingQualifications: string[];
  /** 직업진단에서 "교육 없이 바로 취업"을 고른 회원 — 영업 대상(자격 과정 제안)으로 세지 않는다 */
  jobOnly?: boolean;
}

export const OPPORTUNITY_COLUMNS: RankTableMetric["columns"] = [
  { key: "name", label: "자격증" },
  { key: "interested", label: "관심 회원", align: "right" },
  { key: "targets", label: "영업 대상", align: "right", emphasis: true },
  { key: "openJobs", label: "열린 공고", align: "right" },
  { key: "salary", label: "평균 월급", align: "right" },
];

/** 2300447 → "230만 원" */
function salaryLabel(won: number | null | undefined): string {
  if (!won) return "-";
  return `${formatValue(Math.round(won / 10000))}만 원`;
}

/** missingLabel: 공고 표에 그 자격이 없을 때 칸에 쓸 말(기본 "준비 중" = 아직 안 셈) */
export function buildOpportunities(
  leads: OpportunityInput[],
  demand: CertDemandRow[] | null,
  missingLabel = "준비 중",
): RankTableMetric {
  const counts = new Map<string, { interested: number; targets: number }>();
  for (const lead of leads) {
    const missing = new Set(lead.missingQualifications);
    for (const name of new Set(lead.requiredQualifications)) {
      const c = counts.get(name) ?? { interested: 0, targets: 0 };
      c.interested += 1;
      if (missing.has(name) && !lead.jobOnly) c.targets += 1;
      counts.set(name, c);
    }
  }
  const demandByName = new Map((demand ?? []).map((d) => [d.name, d]));

  const rows = [...counts.entries()]
    .sort((a, b) => b[1].targets - a[1].targets || b[1].interested - a[1].interested || a[0].localeCompare(b[0], "ko"))
    .map(([name, c]) => {
      const d = demandByName.get(name);
      return {
        name,
        interested: c.interested,
        targets: c.targets,
        openJobs: d ? `${formatValue(d.openJobs)}건` : missingLabel,
        salary: salaryLabel(d?.avgMonthlySalary),
        href: `/admin/sales-leads?course=${encodeURIComponent(name)}`,
      };
    });

  return { columns: OPPORTUNITY_COLUMNS, rows, link: { label: "명단", hrefKey: "href" } };
}
