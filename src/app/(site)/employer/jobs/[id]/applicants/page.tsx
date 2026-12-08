import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/layout/page-head";
import { requireUser } from "@/lib/auth/session";
import { getOwnedJob } from "@/services/employer/employer-job.service";
import {
  isEmployerBlocked,
  listApplicantsForJob,
  openApplicant,
} from "@/services/employer/direct-application.service";
import { kstDate } from "@/lib/utils/kst-time";
import type { ResumeItemSectionType } from "@/types/resume";
import { ApplicantStatusButtons } from "@/features/employer/applicant-status-buttons";

const STATUS_LABEL: Record<string, string> = {
  submitted: "새 지원",
  viewed: "열람",
  contacted: "연락함",
  hired: "합격",
  rejected: "불합격",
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

const ITEM_LABEL: Record<ResumeItemSectionType, string> = {
  AWARD: "수상",
  PROJECT: "프로젝트",
  ACTIVITY: "활동",
  VOLUNTEER: "봉사",
  LANGUAGE: "어학",
};

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="font-bold text-slate-900">{title}</p>
      {children}
    </div>
  );
}

const LIST = "mt-1 space-y-1 text-body-2 text-slate-700";

export default async function ApplicantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ a?: string }>;
}) {
  const { id } = await params;
  const { a } = await searchParams;
  const user = await requireUser(`/employer/jobs/${id}/applicants`);
  const job = await getOwnedJob(user.id, id);
  if (!job) notFound();
  if (await isEmployerBlocked(user.id)) {
    return (
      <div className="draft3-theme page-fill">
        <PageHead
          crumbs={[
            { label: "사장님 보드", href: "/employer" },
            { label: "지원자" },
          ]}
          title="지원자"
          description={job.title}
        />
        <div className="mx-auto max-w-5xl px-4.5 py-8">
          <p className="rounded-card bg-white p-5 text-body-2 text-slate-700">
            사업자가 이용 제한 상태라 지원자 정보를 볼 수 없어요. 고객센터로
            문의해 주세요.
          </p>
        </div>
      </div>
    );
  }
  const loaded = (await listApplicantsForJob(user.id, id)) ?? [];
  // 이 공고의 지원자 목록에 있는 id 일 때만 연다(열면 열람 상태로 바뀌므로 다른 공고의 지원은 건드리지 않는다).
  const opened =
    a && loaded.some((x) => x.id === a)
      ? await openApplicant(user.id, a)
      : null;
  // 방금 열어 열람 처리된 지원은 왼쪽 목록에도 바로 반영한다.
  const list = opened
    ? loaded.map((x) => (x.id === opened.id ? opened : x))
    : loaded;
  const s = opened?.snapshot;
  return (
    <div className="draft3-theme page-fill">
      <PageHead
        crumbs={[
          { label: "사장님 보드", href: "/employer" },
          { label: "지원자" },
        ]}
        title={`지원자 ${list.length}명`}
        description={job.title}
      />
      <div className="mx-auto grid max-w-5xl gap-6 px-4.5 py-8 lg:grid-cols-[320px_1fr]">
        <ul className="space-y-2">
          {list.length === 0 && (
            <li className="rounded-card bg-white p-5 text-body-3 text-slate-500">
              아직 지원자가 없어요.
            </li>
          )}
          {list.map((app) => (
            <li key={app.id}>
              <Link
                href={`/employer/jobs/${id}/applicants?a=${app.id}`}
                prefetch={false} // 열면 열람 처리되므로 미리 불러오지 않는다
                className="flex items-center justify-between gap-3 rounded-card bg-white p-4"
              >
                <span className="text-body-2 font-semibold text-slate-900">
                  {app.snapshot?.name ?? "지원자"}
                </span>
                <span className="shrink-0 text-body-3 font-semibold text-slate-600">
                  {STATUS_LABEL[app.status] ?? app.status} ·{" "}
                  {kstDate(app.createdAt).slice(5)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <section className="rounded-card bg-white p-6">
          {!opened ? (
            <p className="text-body-2 text-slate-500">
              왼쪽에서 지원자를 골라 주세요.
            </p>
          ) : !s ? (
            <div>
              <p className="text-body-2 text-slate-500">
                보관 기간이 지나 이력서가 지워졌어요.
              </p>
              <ApplicantStatusButtons
                applicationId={opened.id}
                jobId={id}
                status={opened.status}
              />
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <p className="text-title-3 font-bold text-slate-900">
                  {s.name ?? "지원자"}
                </p>
                <p className="mt-1 text-body-2 text-slate-700">
                  {joinMeta(s.phone, s.email, s.birthDate, s.addressArea)}
                </p>
                {s.phone && (
                  <a
                    href={`tel:${s.phone}`}
                    className="mt-3 inline-block rounded-lg bg-baro-blue-600 px-4 py-2 text-body-3 font-semibold text-white"
                  >
                    전화하기
                  </a>
                )}
                <ApplicantStatusButtons
                  applicationId={opened.id}
                  jobId={id}
                  status={opened.status}
                />
              </div>
              {s.desiredJobTitle && (
                <Block title="희망 직무">
                  <p className="mt-1 text-body-2 text-slate-700">
                    {s.desiredJobTitle}
                  </p>
                </Block>
              )}
              {s.summary && (
                <Block title="자기소개">
                  <p className="mt-1 whitespace-pre-wrap text-body-2 text-slate-700">
                    {s.summary}
                  </p>
                </Block>
              )}
              {!s.experienceHidden && (
                <Block title="경력">
                  {s.hasNoWorkExperience || s.experiences.length === 0 ? (
                    <p className="mt-1 text-body-2 text-slate-600">경력 없음</p>
                  ) : (
                    <ul className={LIST}>
                      {s.experiences.map((e) => (
                        <li key={e.id}>
                          <span className="font-semibold">{e.companyName}</span>
                          {joinMeta(
                            e.jobTitle || e.position,
                            period(e.startDate, e.endDate, e.isCurrent),
                          ) &&
                            ` · ${joinMeta(e.jobTitle || e.position, period(e.startDate, e.endDate, e.isCurrent))}`}
                          {e.responsibilities && (
                            <span className="block whitespace-pre-wrap text-slate-600">
                              {e.responsibilities}
                            </span>
                          )}
                          {e.achievements && (
                            <span className="block whitespace-pre-wrap text-slate-600">
                              성과: {e.achievements}
                            </span>
                          )}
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
                        <span className="font-semibold">{e.schoolName}</span>
                        {joinMeta(
                          e.major,
                          e.graduationDate,
                          e.graduationStatus,
                        ) &&
                          ` · ${joinMeta(e.major, e.graduationDate, e.graduationStatus)}`}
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
                        <span className="font-semibold">{q.name}</span>
                        {joinMeta(q.issuer, q.acquiredAt) &&
                          ` · ${joinMeta(q.issuer, q.acquiredAt)}`}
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
                        <span className="font-semibold">{t.courseName}</span>
                        {joinMeta(
                          t.institution,
                          period(t.startDate, t.endDate),
                        ) &&
                          ` · ${joinMeta(t.institution, period(t.startDate, t.endDate))}`}
                      </li>
                    ))}
                  </ul>
                </Block>
              )}
              {s.skills.length > 0 && (
                <Block title="스킬">
                  <p className="mt-1 text-body-2 text-slate-700">
                    {s.skills.map((k) => k.name).join(", ")}
                  </p>
                </Block>
              )}
              {(Object.keys(ITEM_LABEL) as ResumeItemSectionType[]).map(
                (type) => {
                  const rows = (s.items ?? []).filter(
                    (it) => it.sectionType === type,
                  );
                  if (rows.length === 0) return null;
                  return (
                    <Block key={type} title={ITEM_LABEL[type]}>
                      <ul className={LIST}>
                        {rows.map((it) => {
                          const meta = joinMeta(
                            it.organization,
                            period(it.periodStart, it.periodEnd),
                          );
                          return (
                            <li key={it.id}>
                              <span className="font-semibold">{it.title}</span>
                              {meta && ` · ${meta}`}
                              {it.description && (
                                <span className="block whitespace-pre-wrap text-slate-600">
                                  {it.description}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </Block>
                  );
                },
              )}
              <p className="text-caption-1 text-slate-500">
                {kstDate(s.takenAt)} 지원할 때의 이력서예요. 공고 마감 6개월 뒤
                지워져요.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
