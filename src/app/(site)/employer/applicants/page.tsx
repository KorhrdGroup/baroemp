import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { openApplicantAction, setApplicantStatusAction } from "@/features/employer/applicant-actions";
import { AppBossApplicants } from "@/features/app-ui/app-boss-applicants";
import { loadBossApplicants } from "@/features/app-ui/app-boss-data";

export const metadata: Metadata = { title: "지원자 | 사장님" };

/**
 * 앱 사장님 지원자 탭(확정안 boss.tsx ApplicantsTab, 12/10). ?job= 이면 그 공고만.
 * 웹은 공고별 지원자 화면(/employer/jobs/[id]/applicants)이 있어 사장님 보드로 보낸다.
 */
export default async function EmployerApplicantsPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  if (!(await isAppRequest())) redirect("/employer");
  const { job } = await searchParams;
  const jobId = typeof job === "string" && /^[\w-]{1,64}$/.test(job) ? job : undefined;
  const user = await requireUser(jobId ? `/employer/applicants?job=${jobId}` : "/employer/applicants");
  const { blocked, groups } = await loadBossApplicants(user.id, jobId);
  return (
    <AppBossApplicants
      groups={groups}
      jobFilter={jobId}
      blocked={blocked}
      openAction={openApplicantAction}
      statusAction={setApplicantStatusAction}
    />
  );
}
