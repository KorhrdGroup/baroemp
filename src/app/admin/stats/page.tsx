import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { SERVICE_SUBTABS, STATS_TABS, resolveStatsTab, resolveUsageSource, statsHref } from "@/features/admin/stats/tabs";
import { MembersTab } from "@/features/admin/stats/members-tab";
import { SalesTab } from "@/features/admin/stats/sales-tab";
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-title-3 font-bold text-slate-900">통계</h1>
          <p className="mt-1 text-label-1 text-slate-500">{subtitle}</p>
        </div>
        {periodApplies && (
          // 기간을 바꿔도 보던 탭(· 웹/앱 선택)에 머문다.
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={statsHref(active.tab, p, active.sub, source)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-label-2 font-medium transition-colors",
                  p === days ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
                )}
              >
                {p}일
              </Link>
            ))}
          </div>
        )}
      </div>

      <nav className="flex flex-wrap gap-1 border-b border-slate-200">
        {STATS_TABS.map((t) => (
          <Link
            key={t.key}
            href={statsHref(t.key, days, active.sub)}
            className={cn(
              "-mb-px border-b-2 px-4 py-2.5 text-label-1 font-medium transition-colors",
              t.key === active.tab
                ? "border-brand-blue-500 text-brand-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="pt-2">
        {active.tab === "members" && <MembersTab days={days} />}
        {active.tab === "sales" && <SalesTab days={days} />}
        {active.tab === "patterns" && <PatternsTab days={days} source={source} />}
        {active.tab === "services" && <ServicesTab sub={active.sub} days={days} />}
        {active.tab === "export" && <ExportTab days={days} />}
      </div>
    </div>
  );
}

// 집계 결과라 캐시되면 어제 숫자를 보게 된다.
export const dynamic = "force-dynamic";
