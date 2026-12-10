import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppBossAlerts } from "@/features/app-ui/app-boss-alerts";
import { loadBossAlerts } from "@/features/app-ui/app-boss-data";

export const metadata: Metadata = { title: "알림 | 사장님" };

/** 앱 사장님 알림(확정안 boss.tsx BossAlerts, 12/10): 새 지원 · 마감 3일 안 공고. 웹은 사장님 보드로 */
export default async function EmployerAlertsPage() {
  if (!(await isAppRequest())) redirect("/employer");
  const user = await requireUser("/employer/alerts");
  const { alerts, anyOn } = await loadBossAlerts(user.id);
  return <AppBossAlerts alerts={alerts} anyOn={anyOn} />;
}
