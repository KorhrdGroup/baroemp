import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser } from "@/services/employer/employer-business.service";
import { EmployerJobFormView, JobFormTips } from "@/features/employer/employer-job-form";
import { DEADLINE_DEFAULT_DAYS, EMPLOYER_RULES_VERSION } from "@/lib/employer/constants";
import { hasAgreedEmployerRules } from "@/lib/employer/rules";
import { EmployerHead } from "@/features/employer/employer-head";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { pickBossCategory } from "@/lib/employer/app-view";
import { saveEmployerJobAction } from "@/features/employer/employer-actions";
import { AppBossJobForm } from "@/features/app-ui/app-boss-job-form";
import { BossBlockedScreen } from "@/features/app-ui/app-boss-blocked";
import { loadBossNewJobForm } from "@/features/app-ui/app-boss-data";

export const metadata = { title: "새 공고 | 사장님 보드" };

/** 마감일 기본값: 오늘(한국 날짜) + DEADLINE_DEFAULT_DAYS. */
function defaultDeadline(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(
    new Date(Date.now() + DEADLINE_DEFAULT_DAYS * 86_400_000),
  );
}

export default async function NewEmployerJobPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const user = await requireUser("/employer/jobs/new");
  const business = await getBusinessByUser(user.id);
  if (await isAppRequest()) {
    // 앱 공고 올리기 3단계(확정안 NewJob, 12/10). ?cat= 직종을 고른 채로 연다. 사업자 확인 전이면 확인부터, 확인 뒤 여기로 이어진다
    const { cat } = await searchParams;
    const category = pickBossCategory(typeof cat === "string" ? cat : undefined);
    const self = `/employer/jobs/new${category ? `?cat=${category}` : ""}`;
    if (!business) redirect(`/employer/register?next=${encodeURIComponent(self)}`);
    if (business.blockedAt) return <BossBlockedScreen />;
    return <AppBossJobForm view={await loadBossNewJobForm(user.id, business, category)} action={saveEmployerJobAction} />;
  }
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
          needsRules={!hasAgreedEmployerRules(business, EMPLOYER_RULES_VERSION)}
          initial={{
            title: "", categoryKey: "care_worker", address: "", addressDetail: "", sido: "", sigungu: "", workType: "part_time",
            salaryType: "hourly", salaryAmount: 0, workDays: "", workHours: "", description: "", preferred: "",
            midlifeWelcome: true, careerAny: true, deadline, contactName: business.defaultContactName ?? business.representativeName,
          }}
        />
        )}
        {!business.blockedAt && <JobFormTips />}
      </div>
    </div>
  );
}
