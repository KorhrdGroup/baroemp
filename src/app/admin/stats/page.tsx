import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { SERVICE_SUBTABS, STATS_TABS, resolveStatsTab, resolveUsageSource, statsHref } from "@/features/admin/stats/tabs";
import { MembersTab } from "@/features/admin/stats/members-tab";
import { SalesTab } from "@/features/admin/stats/sales-tab";
import { ChannelsTab } from "@/features/admin/stats/channels-tab";
import { PatternsTab } from "@/features/admin/stats/patterns-tab";
import { ServicesTab } from "@/features/admin/stats/services-tab";
import { ExportTab } from "@/features/admin/stats/export-tab";

export const metadata: Metadata = {
  title: "통계 | 관리자",
};

/** 화면에서 고를 수 있는 기간. 짧게 보면 어제 일이, 길게 보면 추세가 보인다. */
const PERIODS = [7, 30, 90] as const;
const DEFAULT_PERIOD = 30;

function parsePeriod(raw: string | undefined): number {
  const parsed = Number(raw);
  return (PERIODS as readonly number[]).includes(parsed) ? parsed : DEFAULT_PERIOD;
}

/**
 * 관리자 > 통계.
 * 탭 · 하위 탭 · 카드 순서는 features/admin/stats/tabs.ts, 카드 내용은 탭 파일(…-tab.tsx)에 있다.
 * 이 페이지는 기간 · 탭 고르기만 맡는다.
 */
export default async function AdminStatsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; tab?: string; sub?: string; src?: string }>;
}) {
  await assertAdminPage();
  const { period, tab, sub, src } = await searchParams;
  const days = parsePeriod(period);
  const active = resolveStatsTab(tab, sub);
  const source = resolveUsageSource(src);
  const activeTab = STATS_TABS.find((t) => t.key === active.tab)!;
  const activeSub = SERVICE_SUBTABS.find((s) => s.key === active.sub)!;
  const periodApplies = active.tab === "services" ? activeSub.usesPeriod : activeTab.usesPeriod;
  const subtitle = active.tab === "services" ? activeSub.subtitle : activeTab.subtitle;

  return (
    <div className="flex max-w-[1360px] flex-col gap-5 text-[#191F28]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">통계</h1>
          <p className="text-sm text-[#6B7684]">{subtitle}</p>
        </div>
        {periodApplies && (
          // 기간을 바꿔도 보던 탭(· 웹/앱 선택)에 머문다.
          <div className="flex rounded-[10px] bg-[#EEF0F3] p-[3px] text-[13px]">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={statsHref(active.tab, p, active.sub, source)}
                className={cn(
                  "rounded-lg px-3.5 py-[7px] transition-colors",
                  p === days
                    ? "bg-white font-semibold text-[#191F28] shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                    : "text-[#6B7684] hover:text-[#191F28]",
                )}
              >
                {p}일
              </Link>
            ))}
          </div>
        )}
      </div>

      <nav className="flex flex-wrap gap-1 border-b border-[#E5E8EB]">
        {STATS_TABS.map((t) => (
          <Link
            key={t.key}
            href={statsHref(t.key, days, active.sub)}
            className={cn(
              "-mb-px border-b-2 px-4 py-3 text-[15px] whitespace-nowrap transition-colors",
              t.key === active.tab
                ? "border-[#2563EB] font-bold text-[#2563EB]"
                : "border-transparent font-medium text-[#6B7684] hover:text-[#191F28]",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div>
        {active.tab === "members" && <MembersTab days={days} />}
        {active.tab === "sales" && <SalesTab days={days} />}
        {active.tab === "channels" && <ChannelsTab days={days} />}
        {active.tab === "patterns" && <PatternsTab days={days} source={source} />}
        {active.tab === "services" && <ServicesTab sub={active.sub} days={days} />}
        {active.tab === "export" && <ExportTab days={days} />}
      </div>
    </div>
  );
}

// 집계 결과라 캐시되면 어제 숫자를 보게 된다.
export const dynamic = "force-dynamic";
