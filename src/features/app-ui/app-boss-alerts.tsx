import Link from "next/link";
import { Bell, ChevronRight, Clock, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BossAlert } from "@/lib/employer/app-view";
import { AppScreenHeader } from "./app-screen-header";
import { BossEmpty, BossScreen } from "./app-boss-parts";

/*
  사장님 알림(확정안 boss.tsx BossAlerts, 12/10): 새 지원 · 마감 3일 안 공고. 저장 표 없이 그때그때 만든 목록(buildBossAlerts)을 받아 그린다.
  더보기 알림 설정을 끈 종류는 빠진다. 머리 종 → 여기, ← 뒤로는 사장님 홈.
*/
export function AppBossAlerts({ alerts, anyOn }: { alerts: BossAlert[]; anyOn: boolean }) {
  return (
    <BossScreen>
      <AppScreenHeader fallback="/employer" />
      <h1 className="px-5 pt-2 pb-4 text-title-1 font-bold tracking-[-0.02em] text-slate-900">알림</h1>
      {alerts.length ? (
        <ul className="space-y-2 px-5 pt-2 pb-8">
          {alerts.map((it) => (
            <li key={it.id}>
              <Link href={it.href} className="flex items-start gap-3.5 rounded-card bg-white p-5">
                <span
                  className={cn(
                    // 12/11: 색 칸 바탕은 빼고 아이콘만(종류 색은 아이콘에 남김)
                    "mt-0.5 flex size-6 shrink-0 items-center justify-center",
                    it.kind === "apply" ? "text-baro-blue" : "text-amber-600",
                  )}
                >
                  {it.kind === "apply" ? <UserRound className="size-5" aria-hidden /> : <Clock className="size-5" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body-1 font-semibold break-keep text-slate-900">{it.title}</span>
                  <span className="mt-0.5 block truncate text-body-2 text-slate-600 [html[data-ah-big]_&]:whitespace-normal">{it.sub}</span>
                  <span className="mt-1 block text-body-3 text-slate-500">{it.when}</span>
                </span>
                <ChevronRight className="mt-3 size-5 shrink-0 text-slate-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <BossEmpty
          icon={Bell}
          title="새 알림이 없어요"
          desc={anyOn ? "지원자가 생기거나 공고 마감이 다가오면 알려 드려요." : "알림을 모두 꺼 두셨어요. 더보기에서 다시 켤 수 있어요."}
        />
      )}
    </BossScreen>
  );
}
