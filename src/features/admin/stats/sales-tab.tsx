import { getSalesStats } from "@/services/stats/sales-stats.service";
import { pickSummary } from "@/lib/stats/sentences";
import { SALES_CARDS } from "./tabs";
import { MetricBlock, StatSection } from "./ui/section";
import { SummaryBox } from "./ui/summary-box";
import { KpiGrid } from "./ui/kpi-grid";
import { RankTable } from "./ui/rank-table";
import { DistributionBar } from "./ui/distribution-bar";
import { FillRateList } from "./ui/fill-rate-list";

/**
 * 영업: 요약 3줄 → 자격증별 영업 기회 → 상담 처리 속도 → 상담 가능성 등급 → 어디서 왔나 → 영업 정보 채움률.
 * 카드 순서는 tabs.ts 의 SALES_CARDS.
 */
export async function SalesTab({ days }: { days: number }) {
  const data = await getSalesStats(days);

  const cards: Record<(typeof SALES_CARDS)[number], React.ReactNode> = {
    summary: <SummaryBox title={`최근 ${days}일 영업 요약`} items={pickSummary(data.summary)} />,
    opportunities: (
      <StatSection
        title="자격증별 영업 기회"
        caption="진단 1위 직업에 필요한 자격증 · 아직 그 자격이 없는 회원이 영업 대상"
        meta="회원 전체 기준"
      >
        <MetricBlock result={data.opportunities}>
          {(table) => <RankTable data={table} dimKey="targets" empty="아직 직업진단을 마친 회원이 없어요." />}
        </MetricBlock>
        {data.demandNote && <p className="mt-2 text-label-2 text-slate-400">{data.demandNote}</p>}
      </StatSection>
    ),
    speed: (
      <StatSection title="상담 처리 속도" caption={`최근 ${days}일 상담 신청이 첫 연락까지 걸린 시간`}>
        <MetricBlock result={data.speed}>{(items) => <KpiGrid items={items} />}</MetricBlock>
      </StatSection>
    ),
    grades: (
      <StatSection title="상담 가능성 등급" caption="지금 회원들의 등급(A가 가장 높음)" meta="회원 전체 기준">
        <MetricBlock result={data.grades}>{(dist) => <DistributionBar data={dist} />}</MetricBlock>
      </StatSection>
    ),
    channels: (
      <StatSection title="어디서 왔나" caption={`최근 ${days}일 방문자가 처음 들어온 경로별로 가입 · 진단 · 상담까지 간 사람`}>
        <MetricBlock result={data.channels}>
          {(table) => <RankTable data={table} empty="이 기간 방문 기록이 없어요." />}
        </MetricBlock>
        <p className="mt-2 text-label-2 text-slate-400">
          광고 링크 끝에 ?utm_source=instagram 처럼 꼬리표를 붙이면 경로별로 나뉘어 보여요.
        </p>
      </StatSection>
    ),
    fill: (
      <StatSection title="영업 정보 채움률" caption="상담 전화 전에 알고 싶은 정보를 가진 회원 비율">
        <MetricBlock result={data.fill}>{(fill) => <FillRateList data={fill} />}</MetricBlock>
      </StatSection>
    ),
  };

  return (
    <div className="flex flex-col gap-4">
      {SALES_CARDS.map((key) => (
        <div key={key}>{cards[key]}</div>
      ))}
    </div>
  );
}
