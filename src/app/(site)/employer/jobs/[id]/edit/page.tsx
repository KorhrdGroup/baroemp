import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/layout/page-head";
import { requireUser } from "@/lib/auth/session";
import { getOwnedJob, jobToForm } from "@/services/employer/employer-job.service";
import { canApply } from "@/lib/employer/rules";
import { EmployerJobFormView } from "@/features/employer/employer-job-form";

export const metadata = { title: "공고 수정 | 사장님 보드" };

function currentTime(): Date {
  return new Date();
}

export default async function EditEmployerJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/employer/jobs/${id}/edit`);
  const job = await getOwnedJob(user.id, id);
  if (!job) notFound();
  const editable = !job.hiddenReason && canApply(job, currentTime());
  return (
    <div className="draft3-theme page-fill">
      <PageHead crumbs={[{ label: "사장님 보드", href: "/employer" }, { label: "공고 수정" }]} title="공고 수정" />
      <div className="mx-auto max-w-2xl px-4.5 py-8">
        {editable ? (
          <EmployerJobFormView jobId={job.id} initial={jobToForm(job)} />
        ) : (
          <div className="rounded-card bg-white p-6">
            <p className="text-body-2 font-semibold text-slate-800">마감 · 숨김 공고는 고칠 수 없어요. 사장님 보드에서 다시 올리기를 먼저 해 주세요.</p>
            <Link href="/employer" className="mt-4 inline-block text-body-3 font-semibold text-baro-blue-600">사장님 보드로 돌아가기</Link>
          </div>
        )}
      </div>
    </div>
  );
}
