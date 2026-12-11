import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessByUser } from "@/services/employer/employer-business.service";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { listBlockedApplicants } from "@/services/employer/blocked-applicant.service";
import { AppBossBlockedApplicants } from "@/features/app-ui/app-boss-blocked-applicants";
import { EmployerHead } from "@/features/employer/employer-head";
import { BlockedApplicantsList } from "@/features/employer/blocked-applicants-list";

export const metadata: Metadata = { title: "차단한 지원자 | 사장님" };

/** 사장님 › 차단한 지원자(12/11 스토어 검수). 앱은 더보기에서, 웹은 사장님 보드 맨 아래 링크로 들어온다. */
export default async function EmployerBlockedApplicantsPage() {
  const user = await requireUser("/employer/blocked");
  const items = await listBlockedApplicants(user.id);
  if (await isAppRequest()) return <AppBossBlockedApplicants items={items} />;
  // 웹: 사업자 확인 전이면 보드(/employer)처럼 등록으로
  if (!(await getBusinessByUser(user.id))) redirect("/employer/register");
  return (
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[
          { label: "사장님 보드", href: "/employer" },
          { label: "차단한 지원자" },
        ]}
        title="차단한 지원자"
        description="차단한 지원자는 사장님 공고에 지원할 수 없어요. 풀면 다시 지원할 수 있어요(이미 취소된 지원은 돌아오지 않아요)."
      />
      <div className="mx-auto max-w-5xl px-4.5 pt-10 pb-24 lg:px-8">
        <BlockedApplicantsList items={items} />
      </div>
    </div>
  );
}
