import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { listBlockedApplicants } from "@/services/employer/blocked-applicant.service";
import { AppBossBlockedApplicants } from "@/features/app-ui/app-boss-blocked-applicants";

export const metadata: Metadata = { title: "차단한 지원자 | 사장님" };

/** 앱 사장님 더보기 › 차단한 지원자(12/11 스토어 검수). 웹 사장님 보드에는 지원자 신고 · 차단이 아직 없어 보드로 보낸다. */
export default async function EmployerBlockedApplicantsPage() {
  if (!(await isAppRequest())) redirect("/employer");
  const user = await requireUser("/employer/blocked");
  return <AppBossBlockedApplicants items={await listBlockedApplicants(user.id)} />;
}
