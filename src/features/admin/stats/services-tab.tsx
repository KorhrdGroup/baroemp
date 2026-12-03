import Link from "next/link";
import { getAssessmentStats } from "@/services/assessment-stats.service";
import { getJobStats, getResumeStats, getSupportStats } from "@/services/service-stats.service";
import { AssessmentStatsView } from "@/features/admin/assessment-stats-view";
import { JobStatsView } from "@/features/admin/job-stats-view";
import { ResumeStatsView, SupportStatsView } from "@/features/admin/support-resume-stats-view";
import { cn } from "@/lib/utils";
import { SERVICE_SUBTABS, statsHref, type ServiceSubKey } from "./tabs";
import { LoadError } from "./ui/section";

/** 서비스별: 직업진단 · 채용공고 · 지원금 · 이력서를 하위 버튼으로 하나씩 본다(내용은 예전 탭 그대로). */
export function ServicesTab({ sub, days }: { sub: ServiceSubKey; days: number }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 sm:w-fit">
        {SERVICE_SUBTABS.map((s) => (
          <Link
            key={s.key}
            href={statsHref("services", days, s.key)}
            className={cn(
              "rounded-md px-3.5 py-1.5 text-label-1 font-medium transition-colors",
              s.key === sub ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
            )}
          >
            {s.label}
          </Link>
        ))}
      </div>
      {sub === "assessment" && <AssessmentPanel days={days} />}
      {sub === "jobs" && <JobsPanel />}
      {sub === "support" && <SupportPanel days={days} />}
      {sub === "resume" && <ResumePanel days={days} />}
    </div>
  );
}

async function AssessmentPanel({ days }: { days: number }) {
  const data = await getAssessmentStats(days);
  if (data.error) return <LoadError message={data.error} />;
  return <AssessmentStatsView data={data} days={days} />;
}

async function JobsPanel() {
  const data = await getJobStats();
  if (data.error) return <LoadError message={data.error} />;
  return <JobStatsView data={data} />;
}

async function SupportPanel({ days }: { days: number }) {
  const data = await getSupportStats(days);
  if (data.error) return <LoadError message={data.error} />;
  return <SupportStatsView data={data} days={days} />;
}

async function ResumePanel({ days }: { days: number }) {
  const data = await getResumeStats(days);
  if (data.error) return <LoadError message={data.error} />;
  return <ResumeStatsView data={data} days={days} />;
}
