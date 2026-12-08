import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/layout/page-head";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser } from "@/services/employer/employer-business.service";
import { listEmployerJobs } from "@/services/employer/employer-job.service";
import { formatBusinessNumber } from "@/lib/employer/business-number";
import { canApply } from "@/lib/employer/rules";
import { EmployerJobRowActions } from "@/features/employer/employer-job-row-actions";

export const metadata = { title: "사장님 보드 | 한평생 바로취업" };

function currentTime(): Date {
  return new Date();
}

export default async function EmployerBoardPage() {
  const user = await requireUser("/employer");
  const business = await getBusinessByUser(user.id);
  if (!business) redirect("/employer/register");
  const items = await listEmployerJobs(user.id);
  const now = currentTime();
  const open = items.filter((i) => canApply(i.job, now));
  const closed = items.filter((i) => !canApply(i.job, now));
  return (
    <div className="draft3-theme page-fill">
      <PageHead crumbs={[{ label: "마이페이지", href: "/mypage" }, { label: "사장님 보드" }]} title="사장님 보드"
        description={`${business.businessName} · ${formatBusinessNumber(business.businessNumber)}`} />
      <div className="mx-auto max-w-3xl space-y-8 px-4.5 py-8">
        {business.blockedAt && (
          <p className="rounded-card bg-rose-50 p-4 text-body-2 font-semibold text-rose-700">이용이 제한되었어요. 고객센터(02-2135-6513)로 문의해 주세요.</p>
        )}
        {!business.blockedAt && (
          <Link href="/employer/jobs/new" className="flex h-12 items-center justify-center rounded-xl bg-baro-blue-600 text-body-1 font-semibold text-white">+ 새 공고 올리기</Link>
        )}
        {[{ label: "게시 중", list: open }, { label: "마감 · 숨김", list: closed }].map(({ label, list }) => (
          <section key={label}>
            <h2 className="mb-3 text-title-3 font-bold text-slate-900">{label} {list.length}</h2>
            {list.length === 0 ? (
              <p className="rounded-card bg-white p-5 text-body-3 font-medium text-slate-500">아직 없어요.</p>
            ) : (
              <ul className="space-y-3">
                {list.map(({ job, applicantCount, newCount }) => (
                  <li key={job.id} className="rounded-card bg-white p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-body-1 font-semibold text-slate-900">{job.title}</p>
                        <p className="mt-0.5 text-body-3 font-medium text-slate-600">
                          마감 {job.applyDeadline?.slice(0, 10) ?? "-"}
                          {job.hiddenReason ? " · 숨김(관리자 확인 중)" : !canApply(job, now) ? " · 마감" : ""}
                        </p>
                      </div>
                      <Link href={`/employer/jobs/${job.id}/applicants`} className="shrink-0 rounded-full bg-baro-blue-50 px-3 py-1.5 text-body-3 font-semibold text-baro-blue-600">
                        지원자 {applicantCount}{newCount > 0 ? ` · 새 ${newCount}` : ""}
                      </Link>
                    </div>
                    <EmployerJobRowActions jobId={job.id} isOpen={canApply(job, now)} canReopen={!job.hiddenReason} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
