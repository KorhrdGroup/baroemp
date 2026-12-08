import Link from "next/link";
import {
  Briefcase,
  ChevronRight,
  Coins,
  FileEdit,
  FileText,
  Headset,
  Mail,
  Search,
  SearchCheck,
} from "lucide-react";
import { AppPushNudge } from "@/features/app-shell/app-push-setting";
import { daysLeft, deadlineLabel, shortLocation } from "@/features/jobs/job-card";
import { loadActiveJobCount, loadFeaturedTabs, loadMidlifeSupportPrograms } from "@/features/home-draft/load-home-data";
import { getCurrentUser } from "@/lib/auth/session";
import { splitSalary } from "@/lib/salary";
import { cn } from "@/lib/utils";
import type { Job } from "@/types";

/*
  앱 전용 홈 (모바일웹 홈은 Draft3Home 그대로).
  옅은 회색 바탕 위에 둥근 흰 카드를 쌓는 앱 화면. 색은 바로취업 파랑(baro-blue)과 남색(baro-navy) 두 가지와
  그 옅은 단계만 쓴다. 마감 임박(7일 이내)만 빨강.
  데이터는 웹 홈과 같은 읽기(load-home-data, 10분 기억)를 쓴다.
*/

const QUICK_MENU = [
  { label: "일자리 찾기", href: "/jobs", icon: Briefcase },
  { label: "직업진단", href: "/assessment", icon: SearchCheck },
  { label: "이력서 첨삭", href: "/resume", icon: FileEdit },
  { label: "자기소개서", href: "/cover-letter", icon: Mail },
  { label: "지원금 찾기", href: "/benefits", icon: Coins },
  { label: "취업 상담", href: "/consulting", icon: Headset },
];

export async function AppHome() {
  const [activeCount, featuredTabs, supportPrograms, user] = await Promise.all([
    loadActiveJobCount(),
    loadFeaturedTabs(),
    loadMidlifeSupportPrograms(),
    getCurrentUser(),
  ]);
  const closingJobs = featuredTabs.find((t) => t.key === "closing")?.jobs.slice(0, 4) ?? [];
  const name = user?.name?.trim();

  return (
    <div className="page-gray min-h-full bg-baro-page px-4 pt-1 pb-8">
      {/* 휴대폰 알림을 아직 허용하지 않은 사람에게만 보이는 한 줄 */}
      <AppPushNudge />

      {/* 첫 카드: 파랑 판 위 인사 · 공고 수 · 검색 */}
      <section className="rounded-[22px] bg-baro-blue px-5 pt-5 pb-5 text-white">
        <p className="text-body-3 font-medium text-baro-blue-100">
          {name ? `${name}님, 반가워요` : "중장년 일자리, 한 곳에서"}
        </p>
        <h1 className="mt-1 text-[24px] leading-[1.35] font-bold tracking-[-0.02em]">
          지금 진행 중인 공고
          <br />
          <span className="tabular-nums">{activeCount ? activeCount.toLocaleString("ko-KR") : "수만"}</span>건
        </h1>
        <form action="/jobs" className="mt-4 flex h-13 items-center rounded-2xl bg-white pr-2 pl-4">
          <input
            name="keyword"
            type="search"
            enterKeyHint="search"
            placeholder="원하는 일을 검색해 보세요"
            aria-label="일자리 검색"
            className="h-full min-w-0 flex-1 bg-transparent text-body-2 font-medium text-slate-900 outline-none placeholder:text-slate-500"
          />
          <button type="submit" aria-label="검색" className="flex size-10 items-center justify-center rounded-xl text-baro-blue">
            <Search className="size-6" strokeWidth={2.2} />
          </button>
        </form>
      </section>

      {/* 바로가기 6칸 */}
      <nav aria-label="바로가기" className="mt-3 grid grid-cols-3 gap-y-4 rounded-[22px] bg-white px-2 py-5">
        {QUICK_MENU.map(({ label, href, icon: Icon }) => (
          <Link key={href} href={href} className="flex flex-col items-center gap-2 active:scale-95 transition-transform">
            <span className="flex size-13 items-center justify-center rounded-2xl bg-baro-blue-50 text-baro-blue">
              <Icon className="size-6.5" strokeWidth={2} />
            </span>
            <span className="text-body-3 font-semibold text-slate-800">{label}</span>
          </Link>
        ))}
      </nav>

      {/* 직업진단 권유 */}
      <section className="mt-3 rounded-[22px] bg-white p-5">
        <p className="text-body-3 font-bold text-baro-blue">맞춤 추천</p>
        <h2 className="mt-1 text-title-3 leading-[1.4] font-bold break-keep text-slate-900">
          직업진단으로
          <br />
          나에게 맞는 직업 찾기
        </h2>
        <p className="mt-1.5 text-body-3 font-medium text-slate-600">3~5분이면 끝나요. 결과에 맞는 공고도 골라 드려요.</p>
        <Link
          href="/assessment"
          className="mt-4 flex h-13 items-center justify-center rounded-2xl bg-baro-blue text-body-1 font-bold text-white active:bg-baro-blue-600"
        >
          진단 시작하기
        </Link>
      </section>

      <RowCard href="/resume" icon={FileText} eyebrow="AI 가 다듬어 드려요" title="이력서 만들기 · 첨삭" />

      {/* 마감이 가까운 공고 */}
      {closingJobs.length > 0 && (
        <section className="mt-3 rounded-[22px] bg-white px-5 pt-5 pb-2">
          <p className="text-body-3 font-bold text-baro-blue">마감이 가까운</p>
          <div className="flex items-end justify-between">
            <h2 className="mt-0.5 text-title-3 font-bold text-slate-900">오늘의 추천 일자리</h2>
            <Link href="/jobs?closingSoon=1&sort=deadline" className="mb-0.5 inline-flex items-center text-body-3 font-semibold text-slate-600">
              더보기
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
          <ul className="mt-2 divide-y divide-slate-100">
            {closingJobs.map((job) => (
              <li key={job.id}>
                <JobRow job={job} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <RowCard
        href="/benefits"
        icon={Coins}
        navy
        eyebrow="신청할 수 있는 지원금"
        title={supportPrograms.length > 0 ? `중장년 지원사업 ${supportPrograms.length}건` : "나에게 맞는 지원금 찾기"}
      />

      {/* 앱에는 웹 푸터가 없어서, 약관 · 회사 정보는 여기서 연다 */}
      <p className="mt-8 flex justify-center gap-3 text-caption-1 font-medium text-slate-500">
        <Link href="/terms">이용약관</Link>
        <span aria-hidden>·</span>
        <Link href="/privacy" className="font-semibold text-slate-600">
          개인정보처리방침
        </Link>
      </p>
      <p className="mt-1.5 text-center text-caption-1 text-slate-400">한평생그룹 · 사업자등록번호 227-88-03196</p>
    </div>
  );
}

function RowCard({
  href,
  icon: Icon,
  eyebrow,
  title,
  navy = false,
}: {
  href: string;
  icon: typeof Coins;
  eyebrow: string;
  title: string;
  navy?: boolean;
}) {
  return (
    <Link href={href} className="mt-3 flex items-center gap-3.5 rounded-[22px] bg-white p-5 active:bg-slate-50">
      <span
        className={cn(
          "flex size-12 shrink-0 items-center justify-center rounded-2xl",
          navy ? "bg-baro-navy text-white" : "bg-baro-blue-100 text-baro-blue",
        )}
      >
        <Icon className="size-6" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-medium text-slate-600">{eyebrow}</span>
        <span className="block truncate text-body-1 font-bold text-slate-900">{title}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </Link>
  );
}

/** 공고 한 줄: 회사 · 지역 / 제목 / 급여 · 마감. */
function JobRow({ job }: { job: Job }) {
  const salary = splitSalary(job);
  const location = shortLocation(job);
  const left = daysLeft(job);
  const urgent = left !== null && left >= 0 && left <= 7;
  return (
    <Link href={`/jobs/${job.id}`} className="block py-4 active:bg-slate-50">
      <p className="flex min-w-0 items-center gap-1.5 text-body-3 font-medium text-slate-600">
        <span className="truncate">{job.companyName}</span>
        {location && <span aria-hidden className="size-0.5 shrink-0 rounded-full bg-slate-400" />}
        {location && <span className="shrink-0">{location}</span>}
      </p>
      <p className="mt-1 line-clamp-1 text-body-1 font-bold text-slate-900">{job.title}</p>
      <div className="mt-2 flex items-center gap-2">
        <span
          className={cn(
            "rounded-md px-2 py-0.5 text-caption-1 font-bold",
            urgent ? "bg-[#FFECEC] text-baro-danger" : "bg-baro-blue-50 text-baro-blue-600",
          )}
        >
          {deadlineLabel(left)}
        </span>
        <span className="truncate text-body-2 font-semibold text-slate-800">
          {salary.typeLabel && <span className="mr-1 font-medium text-slate-600">{salary.typeLabel}</span>}
          {salary.amount}
        </span>
      </div>
    </Link>
  );
}
