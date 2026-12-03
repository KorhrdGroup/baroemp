import { getSalesStats } from "@/services/stats/sales-stats.service";
import { pickSummary } from "@/lib/stats/sentences";
import { SALES_CARDS, type CardKey } from "./tabs";
import { MetricBlock, StatSection } from "./ui/section";
import { SummaryBox } from "./ui/summary-box";
import { KpiGrid } from "./ui/kpi-grid";
import { RankTable } from "./ui/rank-table";
import { DistributionBar } from "./ui/distribution-bar";
import { FillRateList } from "./ui/fill-rate-list";
import { CertCards, ChannelBars } from "./ui/rank-visuals";
import { CardRows } from "./ui/card-rows";

/**
 * 영업: 요약 → [상담 가능성 등급 | 상담 처리 속도] → 자격증별 영업 기회 → [어디서 왔나 | 영업 정보 채움률].
 * 카드 순서는 tabs.ts 의 SALES_CARDS.
 */
export async function SalesTab({ days }: { days: number }) {
  const data = await getSalesStats(days);

  const cards: Record<CardKey<typeof SALES_CARDS>, React.ReactNode> = {
    summary: <SummaryBox title={`최근 ${days}일 영업 요약`} items={pickSummary(data.summary)} />,
    opportunities: (
      <StatSection
        title="자격증별 영업 기회"
        caption="진단 1위 직업에 필요한 자격증이 아직 없는 회원"
        meta="회원 전체 기준"
      >
        <MetricBlock result={data.opportunities}>
          {(table) => <CertCards data={table} empty="아직 직업진단을 마친 회원이 없어요." />}
        </MetricBlock>
        {data.demandNote && <p className="mt-3 text-xs text-[#8B95A1]">{data.demandNote}</p>}
      </StatSection>
    ),
    speed: (
      <StatSection title="상담 처리 속도" caption={`최근 ${days}일 상담 신청이 첫 연락까지 걸린 시간`}>
        <MetricBlock result={data.speed}>{(items) => <KpiGrid items={items} variant="panel" />}</MetricBlock>
      </StatSection>
    ),
    grades: (
      <StatSection title="상담 가능성 등급" caption="지금 회원들의 등급 · A가 가장 높음" meta="회원 전체 기준">
        <MetricBlock result={data.grades}>{(dist) => <DistributionBar data={dist} />}</MetricBlock>
      </StatSection>
    ),
    channels: (
      <StatSection title="어디서 왔나" caption={`최근 ${days}일 방문자가 처음 들어온 경로별 흐름`}>
        <MetricBlock result={data.channels}>
          {(table) =>
            table.rows.length === 1 ? (
              <>
                <p className="mb-3 text-[13px] font-semibold text-[#4E5968]">{table.rows[0].channel}</p>
                <ChannelBars row={table.rows[0]} />
              </>
            ) : (
              <RankTable data={table} empty="이 기간 방문 기록이 없어요." />
            )
          }
        </MetricBlock>
        <p className="mt-4 rounded-lg bg-[#F7F8FA] px-3 py-2.5 text-xs text-[#8B95A1]">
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

  return <CardRows order={SALES_CARDS} cards={cards} />;
}
