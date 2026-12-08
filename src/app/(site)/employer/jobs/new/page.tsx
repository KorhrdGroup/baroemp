import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser } from "@/services/employer/employer-business.service";
import { EmployerJobFormView, JobFormTips } from "@/features/employer/employer-job-form";
import { DEADLINE_DEFAULT_DAYS } from "@/lib/employer/constants";
import { EmployerHead } from "@/features/employer/employer-head";

export const metadata = { title: "새 공고 | 사장님 보드" };

/** 마감일 기본값: 오늘(한국 날짜) + DEADLINE_DEFAULT_DAYS. */
function defaultDeadline(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(
    new Date(Date.now() + DEADLINE_DEFAULT_DAYS * 86_400_000),
  );
}

export default async function NewEmployerJobPage() {
  const user = await requireUser("/employer/jobs/new");
  const business = await getBusinessByUser(user.id);
  if (!business) redirect("/employer/register");
  const deadline = defaultDeadline();
  return (
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[{ label: "사장님 보드", href: "/employer" }, { label: "새 공고" }]}
        title="새 공고 올리기"
        description={`${business.businessName} 이름으로 올라가요. 네 가지만 채우면 바로 게시돼요.`}
      />
      <div className="mx-auto grid max-w-5xl items-start gap-8 px-4.5 pt-10 pb-24 lg:grid-cols-[minmax(0,1fr)_280px] lg:px-8">
        {business.blockedAt ? (
          <div className="rounded-card bg-rose-50 p-6">
            <p className="text-body-1 font-semibold text-rose-700">이용이 제한되었어요. 고객센터(02-2135-6513)로 문의해 주세요.</p>
            <Link href="/employer" className="mt-4 inline-block text-body-3 font-semibold text-baro-blue-600">사장님 보드로 돌아가기</Link>
          </div>
        ) : (
        <EmployerJobFormView
          initial={{
            title: "", categoryKey: "care_worker", address: "", sido: "", sigungu: "", workType: "part_time",
            salaryType: "hourly", salaryAmount: 0, workDays: "", workHours: "", description: "", preferred: "",
            midlifeWelcome: true, careerAny: true, deadline, contactName: business.representativeName,
          }}
        />
        )}
        {!business.blockedAt && <JobFormTips />}
      </div>
    </div>
  );
}
