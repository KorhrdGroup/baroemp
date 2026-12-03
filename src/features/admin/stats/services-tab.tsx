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
    <div className="flex flex-col gap-5">
      <div className="flex w-fit flex-wrap rounded-[10px] bg-[#EEF0F3] p-[3px] text-[13px]">
        {SERVICE_SUBTABS.map((s) => (
          <Link
            key={s.key}
            href={statsHref("services", days, s.key)}
            className={cn(
              "rounded-lg px-3.5 py-[7px] transition-colors",
              s.key === sub
                ? "bg-white font-semibold text-[#191F28] shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                : "text-[#6B7684] hover:text-[#191F28]",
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
