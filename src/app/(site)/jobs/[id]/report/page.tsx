import { notFound } from "next/navigation";
import { PageHead } from "@/components/layout/page-head";
import { requireUser } from "@/lib/auth/session";
import { getJobRepository } from "@/lib/repositories";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { ReportForm } from "@/features/employer/report-form";
import { isAppRequest } from "@/lib/app-shell/is-app";

export const metadata = { title: "거짓 공고 신고 | 한평생 바로취업" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/jobs/${id}/report`);
  const [job, inApp] = await Promise.all([getJobRepository().findById(id).catch(() => null), isAppRequest()]);
  if (!job || job.externalSource !== EMPLOYER_SOURCE || job.hiddenReason) notFound();
  return (
    <div className="draft3-theme page-fill">
      <PageHead crumbs={[{ label: "일자리", href: "/jobs" }, { label: "신고" }]} title="거짓 공고 신고" description={`${job.companyName} · ${job.title}`} />
      <div className="mx-auto max-w-xl px-4.5 py-8"><ReportForm jobId={id} inApp={inApp} /></div>
    </div>
  );
}
