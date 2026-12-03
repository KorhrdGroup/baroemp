import { getAdminStatsTrend } from "@/services/admin-stats.service";
import { getMemberComposition } from "@/services/member-composition.service";
import { getWithdrawStats, type WithdrawStats } from "@/services/withdraw-stats.service";
import { TrendChart } from "@/features/admin/stats-charts";
import { MemberCompositionView } from "@/features/admin/member-composition-view";
import { CardHead, CountBreakdown, EmptyLine, StatsCard } from "@/features/admin/stats-primitives";
import { kstDate } from "@/lib/utils/kst-time";
import { LoadError } from "./ui/section";

/**
 * 예전 "회원 구성" 탭 내용. 지금은 회원 구성 탭의 "자세히 보기" 안에 접혀 있다.
 * 추이 → 분포 → 탈퇴 순으로, 넓게 보다가 좁혀 들어가는 순서다.
 */
export async function MembersDetails({ days }: { days: number }) {
  const [trend, composition, withdraw] = await Promise.all([
    getAdminStatsTrend(days),
    getMemberComposition(days),
    getWithdrawStats(days),
  ]);

  return (
    <>
      <StatsCard>
        <CardHead title="서비스별 이용 추이" meta={`최근 ${days}일`} />
        <div className="mt-3">
          {trend.error ? <LoadError message={trend.error} /> : <TrendChart rows={trend.rows} />}
        </div>
      </StatsCard>

      {composition.error && composition.kpis.length === 0 ? (
        <LoadError message={composition.error} />
      ) : (
        <MemberCompositionView data={composition} days={days} />
      )}

      {/*
        떠난 사람은 회원 표에 남지 않아 다른 집계에서는 보이지 않는다.
        무엇을 고쳐야 하는지가 여기서만 나오므로 맨 아래에 둔다.
      */}
      {withdraw.error ? <LoadError message={withdraw.error} /> : <WithdrawBlock data={withdraw} days={days} />}
    </>
  );
}

/** 탈퇴 사유: 이유별 건수 + 최근 자유 의견. */
function WithdrawBlock({ data, days }: { data: WithdrawStats; days: number }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <CountBreakdown
        title="탈퇴 사유"
        meta={`최근 ${days}일 · 총 ${data.total}건${data.truncated ? " (1000건까지만 셈)" : ""}`}
        rows={data.reasons}
      />
      <StatsCard>
        <CardHead title="탈퇴하며 남긴 말" meta={`최근 ${data.comments.length}건`} />
        {data.comments.length === 0 ? (
          <EmptyLine text="남긴 말이 아직 없습니다." />
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {data.comments.map((c) => (
              <li key={`${c.occurredAt}-${c.detail}`} className="rounded-lg bg-slate-50 px-3 py-2.5">
                <p className="break-keep text-label-1 text-slate-700">{c.detail}</p>
                <p className="mt-1 text-label-2 text-slate-400">
                  {kstDate(c.occurredAt)}
                  {c.reason ? ` · ${c.reason}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </StatsCard>
    </div>
  );
}
