import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { ArrowLeft, Eye, Mail, Phone, UserRound } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getOwnedJob } from "@/services/employer/employer-job.service";
import {
  isEmployerBlocked,
  listApplicantsForJob,
  openApplicant,
  type DirectApplication,
} from "@/services/employer/direct-application.service";
import { canApply } from "@/lib/employer/rules";
import { PENDING_REVIEW } from "@/lib/employer/constants";
import { kstDate } from "@/lib/utils/kst-time";
import { cn } from "@/lib/utils";
import type { ResumeItemSectionType } from "@/types/resume";
import { daysLeft, deadlineLabel } from "@/features/jobs/job-card";
import { ApplicantStatusButtons } from "@/features/employer/applicant-status-buttons";
import { EmployerHead } from "@/features/employer/employer-head";
import { BossApplicantSafety } from "@/features/app-ui/app-boss-applicant-safety";

/* 지원 상태 꼬리표. 새 지원만 진한 파랑으로 띄우고, 합격은 초록, 나머지는 옅게. */
const STATUS: Record<string, { label: string; className: string }> = {
  submitted: { label: "새 지원", className: "bg-baro-blue text-white" },
  viewed: { label: "열람", className: "bg-slate-100 text-slate-700" },
  contacted: { label: "연락함", className: "bg-baro-blue-50 text-baro-blue-600" },
  hired: { label: "합격", className: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "불합격", className: "bg-slate-100 text-slate-500" },
};

export const metadata = { title: "지원자 | 사장님 보드" };

function period(start?: string, end?: string, current?: boolean) {
  const e = current ? "재직 중" : end;
  if (!start && !e) return "";
  return `${start ?? ""} ~ ${e ?? ""}`;
}

function joinMeta(...parts: Array<string | undefined | null | false>) {
  return parts.filter(Boolean).join(" · ");
}

/** "1965-01-01" → "1965년생". 연도를 못 읽으면 비운다. */
function birthYear(birthDate?: string): string | undefined {
  const y = birthDate?.match(/^(\d{4})/)?.[1];
  return y ? `${y}년생` : undefined;
}

const ITEM_LABEL: Record<ResumeItemSectionType, string> = {
  AWARD: "수상",
  PROJECT: "프로젝트",
  ACTIVITY: "활동",
  VOLUNTEER: "봉사",
  LANGUAGE: "어학",
};

function StatusChip({ status, className }: { status: string; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-caption-1 font-semibold", s?.className ?? "bg-slate-100 text-slate-700", className)}>
      {s?.label ?? status}
    </span>
  );
}

function Initial({ name, size = "md" }: { name?: string; size?: "md" | "lg" }) {
  const ch = name?.trim().charAt(0);
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-baro-blue-50 font-bold text-baro-blue",
        size === "lg" ? "size-14 text-title-3" : "size-10 text-body-1",
      )}
    >
      {ch || <UserRound className="size-5" />}
    </span>
  );
}

/** 이력서 한 덩어리: 굵은 제목 아래 내용. 덩어리끼리는 얇은 선으로 나눈다. */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-slate-100 pt-5">
      <h3 className="text-body-1 font-bold text-slate-900">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

const LIST = "space-y-3 text-body-2 font-medium text-slate-700";

export default async function ApplicantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ a?: string }>;
}) {
  const { id } = await params;
  // 앱은 지원자 탭(확정안 ApplicantsTab, 12/10)에서 이 공고만 본다
  if (await isAppRequest()) redirect(`/employer/applicants?job=${encodeURIComponent(id)}`);
  const { a } = await searchParams;
  const user = await requireUser(`/employer/jobs/${id}/applicants`);
  const job = await getOwnedJob(user.id, id);
  if (!job) notFound();
  const crumbs = [
    { label: "사장님 보드", href: "/employer" },
    { label: "지원자" },
  ];
  if (await isEmployerBlocked(user.id)) {
    return (
      <div className="draft3-theme page-gray bg-baro-page">
        <EmployerHead crumbs={crumbs} title="지원자" description={job.title} />
        <div className="mx-auto max-w-5xl px-4.5 pt-10 pb-24 lg:px-8">
          <p className="rounded-card bg-rose-50 p-6 text-body-1 font-medium break-keep text-slate-700">
            사업자가 이용 제한 상태라 지원자 정보를 볼 수 없어요. 고객센터(02-2135-6513)로 문의해 주세요.
          </p>
        </div>
      </div>
    );
  }
  const loaded = (await listApplicantsForJob(user.id, id)) ?? [];
  // 이 공고의 지원자 목록에 있는 id 일 때만 연다(열면 열람 상태로 바뀌므로 다른 공고의 지원은 건드리지 않는다).
  const opened = a && loaded.some((x) => x.id === a) ? await openApplicant(user.id, a) : null;
  // 방금 열어 열람 처리된 지원은 왼쪽 목록에도 바로 반영한다.
  const list = opened ? loaded.map((x) => (x.id === opened.id ? opened : x)) : loaded;
  const counts = (["submitted", "contacted", "hired"] as const).map((k) => ({ key: k, n: list.filter((x) => x.status === k).length }));

  const isOpen = canApply(job, new Date());
  const left = daysLeft(job);
  const jobStatus = job.hiddenReason === PENDING_REVIEW ? "확인 중이에요(보통 하루 안)" : job.hiddenReason ? "숨김 · 관리자 확인 중" : isOpen ? `게시 중 · ${deadlineLabel(left)}` : "마감";

  return (
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={crumbs}
        title={`지원자 ${list.length}명`}
        description={
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-slate-900">{job.title}</span>
            <span>{jobStatus}</span>
            <Link href={`/jobs/${job.id}`} className="inline-flex items-center gap-1 font-semibold text-baro-blue-600">
              <Eye aria-hidden className="size-4" />
              공고 보기
            </Link>
          </p>
        }
      >
        {list.length > 0 && (
          <ul className="mp-rise mt-6 flex flex-wrap gap-2" style={{ ["--mp-d" as string]: "80ms" }}>
            {counts.map(({ key, n }) => (
              <li key={key} className="flex items-center gap-2 rounded-full bg-slate-50 px-4 py-2 text-body-3 font-semibold text-slate-700">
                {STATUS[key].label}
                <span className={n > 0 && key === "submitted" ? "text-baro-blue-600" : "text-slate-900"}>{n}</span>
              </li>
            ))}
          </ul>
        )}
      </EmployerHead>

      <div className="mx-auto max-w-5xl px-4.5 pt-10 pb-24 lg:px-8">
        {list.length === 0 ? (
          <div className="mp-rise rounded-card bg-white px-6 py-12 text-center" style={{ ["--mp-d" as string]: "120ms" }}>
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <UserRound aria-hidden className="size-6" />
            </span>
            <p className="mt-4 text-title-3 font-bold text-slate-900">아직 지원자가 없어요</p>
            <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">새 지원자가 오면 문자로 알려 드려요.</p>
          </div>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[300px_1fr]">
            {/* 휴대폰에서 지원자를 골랐으면 이력서를 먼저(목록은 아래로). 넓은 화면은 왼쪽 목록 · 오른쪽 이력서. */}
            <ul className={cn("mp-rise space-y-2", opened && "order-last lg:order-none")} style={{ ["--mp-d" as string]: "120ms" }}>
              {list.map((app) => (
                <ApplicantRow key={app.id} app={app} jobId={id} selected={opened?.id === app.id} />
              ))}
            </ul>
            <section aria-label="지원자 이력서" className="mp-rise rounded-card bg-white p-6 sm:p-8" style={{ ["--mp-d" as string]: "160ms" }}>
              {!opened ? (
                <div className="py-10 text-center">
                  <p className="text-body-1 font-bold text-slate-900">지원자를 골라 주세요</p>
                  <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">
                    이력서를 열면 지원자에게 &ldquo;사장님이 이력서를 봤어요&rdquo;로 알려져요.
                  </p>
                </div>
              ) : (
                <ApplicantDetail app={opened} jobId={id} />
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function ApplicantRow({ app, jobId, selected }: { app: DirectApplication; jobId: string; selected: boolean }) {
  const isNew = app.status === "submitted";
  return (
    <li>
      <Link
        href={`/employer/jobs/${jobId}/applicants?a=${app.id}`}
        prefetch={false} // 열면 열람 처리되므로 미리 불러오지 않는다
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-card bg-white p-4 transition-shadow duration-200 hover:shadow-hover",
          selected && "ring-2 ring-baro-blue",
        )}
      >
        <Initial name={app.snapshot?.name} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-body-1 text-slate-900", isNew ? "font-bold" : "font-semibold")}>{app.snapshot?.name ?? "지원자"}</span>
          <span className="block text-body-3 font-medium text-slate-600">{kstDate(app.createdAt).slice(5).replace("-", ".")} 지원</span>
        </span>
        <StatusChip status={app.status} />
      </Link>
    </li>
  );
}

function ApplicantDetail({ app, jobId }: { app: DirectApplication; jobId: string }) {
  const s = app.snapshot;
  return (
    <div>
      <Link href={`/employer/jobs/${jobId}/applicants`} className="mb-5 inline-flex items-center gap-1 text-body-3 font-semibold text-slate-600 lg:hidden">
        <ArrowLeft aria-hidden className="size-4" />
        지원자 목록
      </Link>

      <div className="flex items-start gap-4">
        <Initial name={s?.name} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-title-2 font-extrabold tracking-[-0.02em] text-slate-900">{s?.name ?? "지원자"}</p>
            <StatusChip status={app.status} />
          </div>
          {/* 큰 글씨에서 날짜가 "2026-12-" 에서 끊기지 않게 항목마다 한 덩어리로 둔다. */}
          <p className="mt-1 text-body-2 font-medium text-slate-600">
            {[birthYear(s?.birthDate), s?.addressArea, `${kstDate(app.createdAt)} 지원`]
              .filter(Boolean)
              .map((t, i) => (
                <span key={i} className="whitespace-nowrap">
                  {i > 0 && " · "}
                  {t}
                </span>
              ))}
          </p>
        </div>
      </div>

      {s && (s.phone || s.email) && (
        <div className="mt-6 flex flex-col gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0 space-y-1.5 text-body-2 font-semibold text-slate-900">
            {s.phone && (
              <p className="flex items-center gap-2">
                <Phone aria-hidden className="size-4 shrink-0 text-slate-500" />
                {s.phone}
              </p>
            )}
            {s.email && (
              <p className="flex min-w-0 items-center gap-2">
                <Mail aria-hidden className="size-4 shrink-0 text-slate-500" />
                <span className="truncate">{s.email}</span>
              </p>
            )}
          </div>
          {s.phone && (
            <a href={`tel:${s.phone}`} className="flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-baro-blue px-6 text-body-1 font-semibold text-white">
              <Phone aria-hidden className="size-4" />
              전화하기
            </a>
          )}
        </div>
      )}

      <div className="mt-6">
        <p className="text-body-1 font-bold text-slate-900">지원 결과</p>
        <p className="mt-0.5 text-body-3 font-medium break-keep text-slate-600">전화한 뒤 눌러 주세요. 지원자 마이페이지에 그대로 보여요.</p>
        <ApplicantStatusButtons applicationId={app.id} jobId={jobId} status={app.status} />
      </div>

      {!s ? (
        <p className="mt-8 rounded-xl bg-slate-50 p-5 text-body-2 font-medium text-slate-600">보관 기간이 지나 이력서가 지워졌어요.</p>
      ) : (
        <div className="mt-8 space-y-5">
          {s.desiredJobTitle && (
            <Block title="희망 직무">
              <p className="text-body-2 font-medium text-slate-700">{s.desiredJobTitle}</p>
            </Block>
          )}
          {s.summary && (
            <Block title="자기소개">
              <p className="text-body-2 leading-relaxed font-medium whitespace-pre-wrap text-slate-700">{s.summary}</p>
            </Block>
          )}
          {!s.experienceHidden && (
            <Block title="경력">
              {s.hasNoWorkExperience || s.experiences.length === 0 ? (
                <p className="text-body-2 font-medium text-slate-600">경력 없음</p>
              ) : (
                <ul className={LIST}>
                  {s.experiences.map((e) => (
                    <li key={e.id}>
                      <p className="font-semibold text-slate-900">{e.companyName}</p>
                      {joinMeta(e.jobTitle || e.position, period(e.startDate, e.endDate, e.isCurrent)) && (
                        <p className="text-body-3 text-slate-600">{joinMeta(e.jobTitle || e.position, period(e.startDate, e.endDate, e.isCurrent))}</p>
                      )}
                      {e.responsibilities && <p className="mt-1 whitespace-pre-wrap">{e.responsibilities}</p>}
                      {e.achievements && <p className="mt-1 whitespace-pre-wrap">성과: {e.achievements}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Block>
          )}
          {s.educations.length > 0 && (
            <Block title="학력">
              <ul className={LIST}>
                {s.educations.map((e) => (
                  <li key={e.id}>
                    <span className="font-semibold text-slate-900">{e.schoolName}</span>
                    {joinMeta(e.major, e.graduationDate, e.graduationStatus) && ` · ${joinMeta(e.major, e.graduationDate, e.graduationStatus)}`}
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {s.qualifications.length > 0 && (
            <Block title="자격">
              <ul className={LIST}>
                {s.qualifications.map((q) => (
                  <li key={q.id}>
                    <span className="font-semibold text-slate-900">{q.name}</span>
                    {joinMeta(q.issuer, q.acquiredAt) && ` · ${joinMeta(q.issuer, q.acquiredAt)}`}
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {s.trainings.length > 0 && (
            <Block title="교육">
              <ul className={LIST}>
                {s.trainings.map((t) => (
                  <li key={t.id}>
                    <span className="font-semibold text-slate-900">{t.courseName}</span>
                    {joinMeta(t.institution, period(t.startDate, t.endDate)) && ` · ${joinMeta(t.institution, period(t.startDate, t.endDate))}`}
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {s.skills.length > 0 && (
            <Block title="스킬">
              <ul className="flex flex-wrap gap-1.5">
                {s.skills.map((k) => (
                  <li key={k.id} className="rounded-full bg-slate-100 px-3 py-1 text-body-3 font-semibold text-slate-700">
                    {k.name}
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {(Object.keys(ITEM_LABEL) as ResumeItemSectionType[]).map((type) => {
            const rows = (s.items ?? []).filter((it) => it.sectionType === type);
            if (rows.length === 0) return null;
            return (
              <Block key={type} title={ITEM_LABEL[type]}>
                <ul className={LIST}>
                  {rows.map((it) => {
                    const meta = joinMeta(it.organization, period(it.periodStart, it.periodEnd));
                    return (
                      <li key={it.id}>
                        <span className="font-semibold text-slate-900">{it.title}</span>
                        {meta && ` · ${meta}`}
                        {it.description && <span className="mt-1 block whitespace-pre-wrap">{it.description}</span>}
                      </li>
                    );
                  })}
                </ul>
              </Block>
            );
          })}
          <p className="border-t border-slate-100 pt-5 text-caption-1 font-medium text-slate-500">
            {kstDate(s.takenAt)} 지원할 때의 이력서예요. 공고 마감 6개월 뒤 지워져요.
          </p>
        </div>
      )}
      {/* 지원자 신고 · 차단(12/11 스토어 검수, 앱 지원자 칸과 같은 칸). 차단하면 이 지원이 목록에서 빠진다.
          key: 지원자를 바꿔도(?a= 만 바뀜) 같은 칸이 남아 앞사람에게 쓰던 신고 글이 다음 사람 신고로 가지 않게 새로 만든다 */}
      <BossApplicantSafety key={app.id} applicationId={app.id} name={s?.name ?? "지원자"} unblockWhere="사장님 보드 › 차단한 지원자" />
    </div>
  );
}
