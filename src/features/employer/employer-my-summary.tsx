import Link from "next/link";
import { Briefcase, ChevronRight } from "lucide-react";
import type { EmployerBusiness } from "@/services/employer/employer-business.service";
import { listEmployerJobs } from "@/services/employer/employer-job.service";
import { canApply } from "@/lib/employer/rules";

/**
 * 마이페이지 맨 위 사장님 요약(사업자 등록을 마친 계정만). 계정이 하나라 로그인하면 구직자 마이페이지로 오는데,
 * 사장님은 여기서 새 지원자를 바로 보고 한 번에 지원자 화면으로 간다. 사업자가 없는 회원에게는 부르는 쪽이 아래 입구 배너를 대신 둔다.
 */
export async function EmployerMySummary({ userId, business, delay }: { userId: string; business: EmployerBusiness; delay: number }) {
  const items = business.blockedAt ? [] : await listEmployerJobs(userId).catch(() => []);
  const now = new Date();
  const openCount = items.filter((i) => canApply(i.job, now)).length;
  const newTotal = items.reduce((n, i) => n + i.newCount, 0);
  const busiest = [...items].sort((a, b) => b.newCount - a.newCount)[0];
  const href = newTotal > 0 && busiest ? `/employer/jobs/${busiest.job.id}/applicants` : "/employer";
  const title = business.blockedAt
    ? "이용이 제한되었어요"
    : newTotal > 0
      ? `새 지원자 ${newTotal}명이 기다려요`
      : openCount > 0
        ? `게시 중인 공고 ${openCount}건`
        : "게시 중인 공고가 없어요";
  const action = business.blockedAt ? "확인하기" : newTotal > 0 ? "지원자 보기" : "사장님 보드";

  return (
    <Link
      href={href}
      className="mp-rise mb-8 flex items-center gap-4 rounded-card bg-slate-800 p-5 transition-colors duration-200 hover:bg-slate-700 sm:px-6"
      style={{ ["--mp-d" as string]: `${delay}ms` }}
    >
      <span aria-hidden className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">
        <Briefcase className="size-6" />
        {newTotal > 0 && <span className="absolute top-0 right-0 size-3 rounded-full bg-baro-blue ring-2 ring-slate-800" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-2 font-medium text-slate-300">사장님 보드 · {business.businessName}</span>
        <span className="mt-0.5 block text-title-3 font-semibold break-keep text-white">{title}</span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 text-body-2 font-semibold text-white">
        <span className="hidden sm:inline">{action}</span>
        <ChevronRight aria-hidden className="size-5 text-slate-400" />
      </span>
    </Link>
  );
}
