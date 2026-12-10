import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getOwnedJob, jobToForm } from "@/services/employer/employer-job.service";
import { canApply, hasAgreedEmployerRules } from "@/lib/employer/rules";
import { EMPLOYER_RULES_VERSION, PENDING_REVIEW } from "@/lib/employer/constants";
import { getBusinessByUser } from "@/services/employer/employer-business.service";
import { EmployerJobFormView, JobFormTips } from "@/features/employer/employer-job-form";
import { EmployerHead } from "@/features/employer/employer-head";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { saveEmployerJobAction } from "@/features/employer/employer-actions";
import { AppBossJobForm } from "@/features/app-ui/app-boss-job-form";
import { BossBlockedScreen } from "@/features/app-ui/app-boss-blocked";
import { bossEditJobForm } from "@/features/app-ui/app-boss-data";

export const metadata = { title: "공고 수정 | 사장님 보드" };

function currentTime(): Date {
  return new Date();
}

export default async function EditEmployerJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/employer/jobs/${id}/edit`);
  const job = await getOwnedJob(user.id, id);
  if (!job) notFound();
  // 확인 대기 공고는 걸린 말을 고칠 수 있게 수정을 받는다(직접 마감 · 마감일 지난 글은 제외).
  const pending = job.hiddenReason === PENDING_REVIEW;
  const editable = pending
    ? !job.closedAt && canApply({ ...job, isActive: true, hiddenReason: undefined }, currentTime())
    : !job.hiddenReason && canApply(job, currentTime());
  const business = editable ? await getBusinessByUser(user.id) : null;
  if (await isAppRequest()) {
    // 앱 공고 고치기(확정안 NewJob ?edit=, 12/10): 같은 3단계. 마감 · 숨김 공고는 웹과 같이 고칠 수 없다고 알린다
    if (!editable) {
      return (
        <BossBlockedScreen
          title="마감 · 숨김 공고는 고칠 수 없어요"
          desc="공고 관리에서 다시 올리기로 마감일을 고른 뒤 고쳐 주세요."
          href="/employer/jobs"
          action="공고 관리로 가기"
        />
      );
    }
    if (business?.blockedAt) return <BossBlockedScreen />;
    return <AppBossJobForm view={bossEditJobForm(job, business)} action={saveEmployerJobAction} />;
  }
  return (
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[{ label: "사장님 보드", href: "/employer" }, { label: "공고 수정" }]}
        title="공고 수정"
        description={job.title}
      />
      <div className="mx-auto grid max-w-5xl items-start gap-8 px-4.5 pt-10 pb-24 lg:grid-cols-[minmax(0,1fr)_280px] lg:px-8">
        {editable ? (
          <>
            {pending && (
              <p className="rounded-card bg-amber-50 p-5 text-body-2 font-semibold break-keep text-amber-800 lg:col-span-2">
                확인 중이에요(보통 하루 안). 걸린 말을 고쳐 저장하면 다시 확인해요.
              </p>
            )}
            <EmployerJobFormView
              jobId={job.id}
              initial={jobToForm(job)}
              needsRules={Boolean(business && !hasAgreedEmployerRules(business, EMPLOYER_RULES_VERSION))}
            />
          </>
        ) : (
          <div className="rounded-card bg-white p-6">
            <p className="text-body-1 font-semibold break-keep text-slate-800">마감 · 숨김 공고는 고칠 수 없어요. 사장님 보드에서 다시 올리기를 먼저 해 주세요.</p>
            <Link href="/employer" className="mt-4 inline-block text-body-3 font-semibold text-baro-blue-600">사장님 보드로 돌아가기</Link>
          </div>
        )}
        {editable && <JobFormTips />}
      </div>
    </div>
  );
}
