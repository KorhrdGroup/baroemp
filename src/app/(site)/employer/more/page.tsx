import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { saveEmployerNotifyAction, saveEmployerShopAction } from "@/features/employer/employer-app-actions";
import { AppBossMore } from "@/features/app-ui/app-boss-more";
import { loadBossMore } from "@/features/app-ui/app-boss-data";

export const metadata: Metadata = { title: "더보기 | 사장님" };

/** 앱 사장님 더보기 탭(확정안 boss.tsx MoreTab, 12/10). 웹에는 없는 화면이라 사장님 보드로 보낸다 */
export default async function EmployerMorePage() {
  if (!(await isAppRequest())) redirect("/employer");
  const user = await requireUser("/employer/more");
  return <AppBossMore view={await loadBossMore(user)} shopAction={saveEmployerShopAction} notifyAction={saveEmployerNotifyAction} />;
}
