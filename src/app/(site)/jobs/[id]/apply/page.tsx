import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/layout/page-head";
import { requireUser } from "@/lib/auth/session";
import { getJobRepository, getResumeRepository } from "@/lib/repositories";
import { canApply } from "@/lib/employer/rules";
import { directApplyConsentText } from "@/lib/employer/constants";
import { getMyDirectApplication } from "@/services/employer/direct-application.service";
import { ApplyForm } from "@/features/employer/apply-form";
import { MAX_RESUMES_PER_USER } from "@/services/resume.service";

export const metadata = { title: "바로 지원하기 | 한평생 바로취업" };

export default async function ApplyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /** resume: 이력서 고치기에서 "이 이력서로 지원하기"로 왔으면 그 이력서를 골라 둔다 */
  searchParams: Promise<{ resume?: string }>;
}) {
  const { id } = await params;
  const { resume: pickedResumeId } = await searchParams;
  const user = await requireUser(`/jobs/${id}/apply`);
  const job = await getJobRepository().findById(id).catch(() => null);
  if (!job || job.hiddenReason) notFound();
  if (!canApply(job, new Date()) || job.ownerUserId === user.id) redirect(`/jobs/${id}`);
  const mine = await getMyDirectApplication(user.id, id);
  if (mine && mine.status !== "cancelled") redirect(`/jobs/${id}`);
  const resumes = (await getResumeRepository().findAll({ userId: user.id })).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return (
    <div className="draft3-theme page-fill">
      <PageHead crumbs={[{ label: "일자리", href: "/jobs" }, { label: "바로 지원하기" }]} title="바로 지원하기" description={`${job.companyName} · ${job.title}`} />
      <div className="mx-auto max-w-xl px-4.5 py-8">
        {resumes.length === 0 ? (
          <div className="rounded-card bg-white p-6 text-body-2 font-medium text-slate-700">
            지원하려면 이력서가 필요해요.
            <Link href={`/resume/new?job=${id}`} className="mt-4 block font-semibold text-baro-blue-600">이력서 쓰러 가기 ›</Link>
          </div>
        ) : (
          <ApplyForm
            jobId={id}
            canAddResume={resumes.length < MAX_RESUMES_PER_USER}
            defaultResumeId={resumes.some((r) => r.id === pickedResumeId) ? pickedResumeId : resumes[0]?.id}
            resumes={resumes.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updatedAt, completeness: r.completeness }))}
            consentText={directApplyConsentText(job.companyName)}
          />
        )}
      </div>
    </div>
  );
}
