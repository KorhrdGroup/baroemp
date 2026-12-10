import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { closeEmployerJobAction, reopenEmployerJobAction } from "@/features/employer/employer-actions";
import { AppBossJobs } from "@/features/app-ui/app-boss-jobs";
import { loadBossJobs } from "@/features/app-ui/app-boss-data";

export const metadata: Metadata = { title: "공고 관리 | 사장님" };

/** 앱 사장님 공고 관리 탭(확정안 boss.tsx JobsTab, 12/10). 웹은 사장님 보드(/employer)가 같은 일을 해서 그리로 보낸다 */
export default async function EmployerJobsPage() {
  if (!(await isAppRequest())) redirect("/employer");
  const user = await requireUser("/employer/jobs");
  return <AppBossJobs jobs={await loadBossJobs(user.id)} closeAction={closeEmployerJobAction} reopenAction={reopenEmployerJobAction} />;
}
