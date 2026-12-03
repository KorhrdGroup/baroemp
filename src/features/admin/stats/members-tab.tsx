import { getMemberOverview } from "@/services/stats/member-overview.service";
import { pickSummary } from "@/lib/stats/sentences";
import { MEMBERS_CARDS } from "./tabs";
import { MembersDetails } from "./members-details";
import { DetailsFold, MetricBlock, SmallSampleNote, StatSection } from "./ui/section";
import { SummaryBox } from "./ui/summary-box";
import { KpiGrid } from "./ui/kpi-grid";
import { FunnelBars } from "./ui/funnel-bars";
import { CohortTable } from "./ui/cohort-table";

/**
 * 회원 구성: 요약 3줄 → 숫자 카드 → 단계마다 몇 명 남나 → 다시 찾아온 사람 → (접힘) 예전 카드.
 * 카드 순서는 tabs.ts 의 MEMBERS_CARDS.
 */
export async function MembersTab({ days }: { days: number }) {
  const data = await getMemberOverview(days);

  const cards: Record<(typeof MEMBERS_CARDS)[number], React.ReactNode> = {
    summary: <SummaryBox title={`최근 ${days}일 요약`} items={pickSummary(data.summary)} />,
    kpis: <MetricBlock result={data.kpis}>{(items) => <KpiGrid items={items} />}</MetricBlock>,
    funnel: (
      <StatSection title="단계마다 몇 명 남나" caption={`최근 ${days}일에 가입한 사람이 다음 단계로 얼마나 넘어갔는지`}>
        <MetricBlock result={data.funnel}>{(funnel) => <FunnelBars data={funnel} />}</MetricBlock>
        <SmallSampleNote n={data.cohortSize} />
      </StatSection>
    ),
    retention: (
      <StatSection title="다시 찾아온 사람" caption="가입한 주별로, 1주 뒤와 4주 뒤에 다시 들어온 비율">
        <MetricBlock result={data.retention}>{(cohort) => <CohortTable data={cohort} />}</MetricBlock>
      </StatSection>
    ),
    details: (
      <DetailsFold label="자세히 보기 · 이용 추이 · 연령대 · 지역 · 탈퇴 사유">
        <MembersDetails days={days} />
      </DetailsFold>
    ),
  };

  return (
    <div className="flex flex-col gap-4">
      {MEMBERS_CARDS.map((key) => (
        <div key={key}>{cards[key]}</div>
      ))}
    </div>
  );
}
