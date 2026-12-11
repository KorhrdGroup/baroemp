import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BadgeCheck, ChevronRight, FilePlus2, MessageSquareText, PhoneCall, Send, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser } from "@/services/employer/employer-business.service";
import { listEmployerJobs, type EmployerJobListItem } from "@/services/employer/employer-job.service";
import { formatBusinessNumber } from "@/lib/employer/business-number";
import { canApply, hasAgreedEmployerRules } from "@/lib/employer/rules";
import { EMPLOYER_RULES_VERSION, PENDING_REVIEW } from "@/lib/employer/constants";
import { EmployerRulesAgreeCard } from "@/features/employer/employer-rules-agree-card";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { formatSalary } from "@/lib/salary";
import { cn } from "@/lib/utils";
import { daysLeft, deadlineLabel, shortLocation } from "@/features/jobs/job-card";
import { EmployerJobRowActions } from "@/features/employer/employer-job-row-actions";
import { EmployerHead } from "@/features/employer/employer-head";
import type { Job } from "@/types";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppBossHome } from "@/features/app-ui/app-boss-home";
import { loadBossHome } from "@/features/app-ui/app-boss-data";

export const metadata = { title: "사장님 보드 | 한평생 바로취업" };

function currentTime(): Date {
  return new Date();
}

/** 직종 이름. 사장님 글은 직종 묶음의 첫 코드로 저장되므로 그 묶음 이름을 쓴다. */
function categoryLabel(job: Job): string {
  return JOB_CATEGORY_GROUPS.find((g) => g.prefixes[0] === job.jobCategory)?.label ?? "기타";
}

/** 처음 온 사장님께 흐름을 세 걸음으로 보여 준다(공고가 하나도 없을 때만). */
const HOW_IT_WORKS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: FilePlus2, title: "공고 올리기", body: "하는 일 · 급여 · 근무 시간을 적으면 일자리 찾기에 \"사장님 직접\"으로 바로 올라가요." },
  { icon: Send, title: "이력서로 지원 받기", body: "구직자가 이력서를 골라 바로 지원해요. 새 지원자가 오면 문자로 알려 드려요." },
  { icon: PhoneCall, title: "연락하고 결과 알리기", body: "이력서를 보고 전화한 뒤 연락함 · 합격 · 불합격을 눌러 주면 지원자에게도 보여요." },
];

/** 확인 대기(게시 전 거르기에 걸림)이면서 아직 마감 전인 공고. 사장님 눈에는 "게시 중" 묶음에 둔다. */
function isPendingLive(job: Job, now: Date): boolean {
  return job.hiddenReason === PENDING_REVIEW && !job.closedAt && canApply({ ...job, isActive: true, hiddenReason: undefined }, now);
}

export default async function EmployerBoardPage({ searchParams }: { searchParams: Promise<{ pending?: string }> }) {
  const user = await requireUser("/employer");
  // 앱(BaroJobApp): 사장님 모드 홈(확정안 boss.tsx BossHome, 12/10). 사업자 확인 전이어도 홈을 보여 주고 확인 카드로 안내한다. 웹 보드는 아래 그대로
  if (await isAppRequest()) return <AppBossHome view={await loadBossHome(user.id)} />;
  const business = await getBusinessByUser(user.id);
  if (!business) redirect("/employer/register");
  const justPending = (await searchParams).pending === "1";
  const items = await listEmployerJobs(user.id);
  const now = currentTime();
  const open = items.filter((i) => canApply(i.job, now) || isPendingLive(i.job, now));
  const closed = items.filter((i) => !canApply(i.job, now) && !isPendingLive(i.job, now));
  const needsRules = !business.blockedAt && !hasAgreedEmployerRules(business, EMPLOYER_RULES_VERSION);
  const applicantTotal = items.reduce((n, i) => n + i.applicantCount, 0);
  const newTotal = items.reduce((n, i) => n + i.newCount, 0);
  // 새 지원자가 가장 많은 공고로 바로 보낸다.
  const busiest = [...items].sort((a, b) => b.newCount - a.newCount)[0];

  /* 맨 위 판에는 지금 할 일 하나만 크게(마이페이지 "다음에 할 일"과 같은 판). */
  const hero = business.blockedAt
    ? null
    : newTotal > 0 && busiest
      ? {
          label: "새 지원자",
          title: `새 지원자 ${newTotal}명이 기다려요`,
          message: "이력서를 열어 보면 지원자에게 \"사장님이 이력서를 봤어요\"로 알려져요.",
          href: `/employer/jobs/${busiest.job.id}/applicants`,
          action: "지원자 보기",
        }
      : items.length === 0
        ? {
            label: "첫 공고",
            title: "첫 구인 공고를 올려 보세요",
            message: "사업자 확인을 마쳤어요. 공고를 올리면 구직자가 이력서로 바로 지원해요.",
            href: "/employer/jobs/new",
            action: "새 공고 올리기",
          }
        : {
            label: "공고 현황",
            title: open.length > 0 ? `게시 중인 공고 ${open.length}건` : "게시 중인 공고가 없어요",
            message:
              open.length > 0
                ? `지금까지 지원자 ${applicantTotal}명. 새 지원이 오면 문자로 알려 드려요.`
                : "마감한 공고를 다시 올리거나 새 공고를 올려 보세요.",
            href: "/employer/jobs/new",
            action: "새 공고 올리기",
          };

  return (
    // 마이페이지와 같은 짜임: 흰 띠(인사 · 지금 할 일) 아래 회색 바탕에 흰 카드.
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[{ label: "마이페이지", href: "/mypage" }, { label: "사장님 보드" }]}
        title={`${business.businessName} 사장님, 반가워요`}
        description={
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>사업자 {formatBusinessNumber(business.businessNumber)}</span>
            {!business.blockedAt && (
              <span className="inline-flex items-center gap-1 font-semibold text-baro-blue-600">
                <BadgeCheck aria-hidden className="size-4" />
                국세청 확인 완료
              </span>
            )}
          </p>
        }
      >
        {needsRules && <EmployerRulesAgreeCard />}
        {justPending && !business.blockedAt && (
          <p role="status" className="mp-rise mt-6 rounded-card bg-amber-50 p-5 text-body-1 font-semibold break-keep text-amber-900" style={{ ["--mp-d" as string]: "60ms" }}>
            공고를 저장했어요. 확인이 필요한 말이 있어 관리자가 확인한 뒤 게시돼요(보통 하루 안).
          </p>
        )}
        {business.blockedAt ? (
          <div className="mp-rise mt-6 rounded-card bg-rose-50 p-6 sm:p-9" style={{ ["--mp-d" as string]: "80ms" }}>
            <p className="text-title-3 font-bold text-rose-700">이용이 제한되었어요</p>
            <p className="mt-2 text-body-1 font-medium break-keep text-slate-700">
              새 공고를 올리거나 지원자 정보를 볼 수 없어요. 고객센터(02-2135-6513)로 문의해 주세요.
            </p>
          </div>
        ) : (
          hero && (
            <div
              style={{ ["--mp-d" as string]: "80ms" }}
              className="mp-rise mt-6 flex flex-col gap-5 rounded-card bg-[linear-gradient(115deg,#EEF4FF_0%,#D6E5FF_55%,#B9D2FF_100%)] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-9"
            >
              <div className="min-w-0">
                <p className="inline-flex -translate-y-1 rounded-full bg-white px-3 py-1 text-body-3 font-semibold text-baro-blue-600">{hero.label}</p>
                <h2 className="mt-2 text-title-2 font-extrabold tracking-[-0.02em] break-keep text-baro-navy">{hero.title}</h2>
                <p className="mt-2 text-body-1 font-medium break-keep text-slate-700">{hero.message}</p>
              </div>
              <Link
                href={hero.href}
                className="flex h-14 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-baro-blue px-7 text-body-1 font-semibold text-white"
              >
                {hero.action}
                <ArrowRight aria-hidden className="size-5" />
              </Link>
            </div>
          )
        )}
      </EmployerHead>

      <div className="mx-auto max-w-5xl px-4.5 pt-10 pb-24 lg:px-8">
        {items.length === 0 ? (
          <section aria-labelledby="employer-how" className="mp-rise" style={{ ["--mp-d" as string]: "160ms" }}>
            <h2 id="employer-how" className="text-title-3 font-bold text-slate-900">
              이렇게 쓰면 돼요
            </h2>
            <ol className="mt-3.5 grid gap-3 sm:grid-cols-3">
              {HOW_IT_WORKS.map(({ icon: Icon, title, body }, i) => (
                <li key={title} className="rounded-card bg-white p-6">
                  <span className="flex size-11 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <p className="mt-5 text-body-3 font-semibold text-baro-blue-600">{i + 1}단계</p>
                  <p className="mt-0.5 text-body-1 font-bold text-slate-900">{title}</p>
                  <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">{body}</p>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <>
            <JobSection id="employer-open" title="게시 중" items={open} now={now} delay={160} empty="게시 중인 공고가 없어요." />
            {/* 사장님이 지원자에게 하는 연락은 화면 밖(전화)이라, 상태를 눌러 달라는 말을 목록 아래 한 번만 둔다. */}
            {open.some((i) => i.applicantCount > 0) && (
              <p className="mp-rise mt-4 flex items-start gap-2 text-body-3 font-medium break-keep text-slate-600" style={{ ["--mp-d" as string]: "200ms" }}>
                <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-slate-500" />
                지원자에게 전화한 뒤 연락함 · 합격 · 불합격을 눌러 주세요. 지원자 마이페이지에 그대로 보여요.
              </p>
            )}
            {closed.length > 0 && (
              <JobSection id="employer-closed" title="마감 · 숨김" items={closed} now={now} delay={240} empty="" muted />
            )}
          </>
        )}
        {/* 지원자 이력서 맨 아래 "차단하기"로 막은 사람을 풀어 주는 곳(12/11 스토어 검수) */}
        <p className="mt-11 text-right">
          <Link href="/employer/blocked" className="inline-flex min-h-11 items-center gap-1 text-body-3 font-semibold text-slate-600">
            차단한 지원자
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </p>
      </div>
    </div>
  );
}

function JobSection({
  id,
  title,
  items,
  now,
  delay,
  empty,
  muted = false,
}: {
  id: string;
  title: string;
  items: EmployerJobListItem[];
  now: Date;
  delay: number;
  empty: string;
  /** 마감 · 숨김 묶음은 숫자를 한 단계 옅게. */
  muted?: boolean;
}) {
  return (
    <section aria-labelledby={id} className="mp-rise mt-11 first:mt-0" style={{ ["--mp-d" as string]: `${delay}ms` }}>
      <h2 id={id} className="flex items-baseline gap-2 text-title-3 font-bold text-slate-900">
        {title}
        <span className={muted ? "text-slate-500" : "text-baro-blue-600"}>{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <p className="mt-3.5 rounded-card bg-white p-6 text-body-2 font-medium text-slate-600">{empty}</p>
      ) : (
        <ul className="mt-3.5 space-y-3">
          {items.map((item) => (
            <JobRow key={item.job.id} item={item} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}

function JobRow({ item: { job, applicantCount, newCount }, now }: { item: EmployerJobListItem; now: Date }) {
  const isOpen = canApply(job, now);
  const pending = isPendingLive(job, now);
  const left = daysLeft(job);
  const status = pending
    ? { label: "확인 중이에요(보통 하루 안)", className: "bg-amber-50 text-amber-800" }
    : job.hiddenReason
    ? { label: "숨김 · 관리자 확인 중", className: "bg-amber-50 text-amber-800" }
    : isOpen
      ? { label: `게시 중 · ${deadlineLabel(left)}`, className: left !== null && left <= 3 ? "bg-rose-50 text-[#D04040]" : "bg-baro-blue-50 text-baro-blue-600" }
      : { label: "마감", className: "bg-slate-100 text-slate-600" };
  const meta = [categoryLabel(job), shortLocation(job), formatSalary(job)].filter(Boolean).join(" · ");

  return (
    <li className="rounded-card bg-white">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
        <div className="min-w-0 flex-1">
          <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-caption-1 font-semibold", status.className)}>{status.label}</span>
          <p className={cn("mt-2 line-clamp-2 text-body-1 leading-snug font-bold break-keep", isOpen || pending ? "text-slate-900" : "text-slate-600")}>{job.title}</p>
          <p className="mt-1 truncate text-body-3 font-medium text-slate-600">{meta}</p>
          <p className="mt-0.5 text-body-3 font-medium text-slate-500">마감일 {job.applyDeadline?.slice(0, 10) ?? "-"}</p>
        </div>
        {/* 지원자 수가 이 화면에서 가장 중요한 숫자라 오른쪽에 크게. 새 지원이 있으면 파랑 판으로 띄운다. */}
        <Link
          href={`/employer/jobs/${job.id}/applicants`}
          className={cn(
            "flex shrink-0 items-center justify-between gap-4 rounded-xl px-5 py-3.5 sm:w-48",
            newCount > 0 ? "bg-baro-blue text-white" : "bg-slate-50 text-slate-900",
          )}
        >
          <span>
            <span className={cn("block text-body-3 font-semibold", newCount > 0 ? "text-white/85" : "text-slate-600")}>지원자</span>
            <span className="block text-title-2 font-extrabold tracking-[-0.02em]">
              {applicantCount}
              <span className="ml-0.5 text-body-2 font-semibold">명</span>
            </span>
          </span>
          <span className="flex items-center gap-1 text-body-3 font-semibold">
            {newCount > 0 ? `새 ${newCount}` : "보기"}
            <ChevronRight aria-hidden className="size-4" />
          </span>
        </Link>
      </div>
      <EmployerJobRowActions jobId={job.id} isOpen={isOpen} canReopen={!job.hiddenReason} pending={pending} />
    </li>
  );
}
