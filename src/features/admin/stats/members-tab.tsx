import { getMemberOverview } from "@/services/stats/member-overview.service";
import { pickSummary } from "@/lib/stats/sentences";
import { MEMBERS_CARDS, type CardKey } from "./tabs";
import { MembersDetails } from "./members-details";
import { DetailsFold, MetricBlock, SmallSampleNote, StatSection } from "./ui/section";
import { SummaryBox } from "./ui/summary-box";
import { KpiGrid } from "./ui/kpi-grid";
import { FunnelBars } from "./ui/funnel-bars";
import { CohortTable } from "./ui/cohort-table";
import { CardRows } from "./ui/card-rows";

/**
 * 회원 구성: 요약 → 숫자 카드 → [단계마다 몇 명 남나 | 다시 찾아온 사람] → (접힘) 예전 카드.
 * 카드 순서는 tabs.ts 의 MEMBERS_CARDS.
 */
export async function MembersTab({ days }: { days: number }) {
  const data = await getMemberOverview(days);

  const cards: Record<CardKey<typeof MEMBERS_CARDS>, React.ReactNode> = {
    summary: <SummaryBox title={`최근 ${days}일 요약`} items={pickSummary(data.summary)} />,
    kpis: <MetricBlock result={data.kpis}>{(items) => <KpiGrid items={items} prevLabel={`직전 ${days}일`} />}</MetricBlock>,
    funnel: (
      <StatSection title="단계마다 몇 명 남나" caption={`최근 ${days}일 가입자가 다음 단계로 넘어간 흐름`}>
        <MetricBlock result={data.funnel}>{(funnel) => <FunnelBars data={funnel} />}</MetricBlock>
        <SmallSampleNote n={data.cohortSize} />
      </StatSection>
    ),
    retention: (
      <StatSection title="다시 찾아온 사람" caption="가입한 주별, 1주 · 4주 뒤 재방문 비율">
        <MetricBlock result={data.retention}>{(cohort) => <CohortTable data={cohort} />}</MetricBlock>
      </StatSection>
    ),
    details: (
      <DetailsFold label="자세히 보기 · 이용 추이 · 연령대 · 지역 · 탈퇴 사유">
        <MembersDetails days={days} />
      </DetailsFold>
    ),
  };

  return <CardRows order={MEMBERS_CARDS} cards={cards} />;
}
