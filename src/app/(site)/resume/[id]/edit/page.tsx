import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getJobRepository, getResumeRepository, getResumeTemplateRepository } from "@/lib/repositories";
import { canApply } from "@/lib/employer/rules";
import { getMyDirectApplication } from "@/services/employer/direct-application.service";
import { getResumeDetail } from "@/services/resume.service";
import { buildResumeSectionOptions } from "@/lib/resume/completeness";
import { ResumeEditor } from "@/features/resume/resume-editor";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppResumeEdit } from "@/features/app-ui/app-resume-edit";
import { resumeMailReady } from "@/services/resume-mail.service";
import { resumeMailRecipient, usableMailAddress } from "@/lib/resume/resume-mail";

export const metadata: Metadata = {
  title: "이력서 편집 | 한평생 바로취업",
};

export default async function ResumeEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/resume/${id}/edit`);

  const resume = await getResumeRepository().findById(id);
  if (!resume || resume.userId !== user.id) notFound();

  // AI 에이전트(=양식)는 편집 화면 상단에서 바꿀 수 있게 목록을 함께 내려준다.
  const [detail, templates] = await Promise.all([
    getResumeDetail(id),
    getResumeTemplateRepository().findAll({ status: "active" }),
  ]);
  if (!detail) notFound();

  // 사장님 공고의 "바로 지원하기"에서 이력서가 없어 쓰러 왔다면(?job= 로 만든 이력서), 다 쓴 뒤 지원 화면으로 돌아갈 길을 둔다.
  const targetJob = resume.targetJobId ? await getJobRepository().findById(resume.targetJobId).catch(() => null) : null;
  const applyJob =
    targetJob && !targetJob.hiddenReason && canApply(targetJob, new Date()) && targetJob.ownerUserId !== user.id
      ? targetJob
      : null;
  const applied = applyJob ? await getMyDirectApplication(user.id, applyJob.id).catch(() => null) : null;
  const showApplyLink = Boolean(applyJob && (!applied || applied.status === "cancelled"));

  // 앱(웹뷰)은 확정안 이력서 고치기(features/app-ui/app-resume-edit.tsx). 웹 · 모바일웹은 아래 편집기 그대로
  if (await isAppRequest()) {
    return <AppResumeEdit canMail={resumeMailReady()} mailTo={resumeMailRecipient(user)} mailSuggest={usableMailAddress(user.email)} initialDetail={detail} applyJob={showApplyLink && applyJob ? { id: applyJob.id, companyName: applyJob.companyName } : null} />;
  }

  const ordered = [...templates].sort((a, b) => a.orderIndex - b.orderIndex);
  const templateOptions = ordered.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    description: t.description,
  }));

  // 편집 중에도 항목을 넣고 뺄 수 있게, 작성 시작 화면과 같은 목록을 내려준다.
  const sectionOptions = buildResumeSectionOptions(ordered);

  return (
    // 흰 머리 아래 회색 바탕에 흰 카드(테두리 · 그림자 없음). /draft3 색 구성 (globals.css .draft3-theme).
    <div className="draft3-theme min-h-screen bg-baro-page print:min-h-0 print:bg-transparent">
      {/* 화면 머리와 두 칸 짜임(폭 · 여백)은 편집기가 직접 잡는다 - 머리는 화면 끝까지, 본문은 max-w-7xl. */}
      {showApplyLink && applyJob && (
        <div className="bg-baro-blue-50 print:hidden">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4.5 py-3 lg:px-8">
            <p className="min-w-0 text-body-3 font-semibold break-keep text-baro-navy">
              다 쓰셨으면 {applyJob.companyName}에 이 이력서로 바로 지원할 수 있어요.
            </p>
            <Link href={`/jobs/${applyJob.id}/apply?resume=${resume.id}`} className="shrink-0 text-body-3 font-semibold text-baro-blue-600">
              지원하러 가기 ›
            </Link>
          </div>
        </div>
      )}
      <ResumeEditor initialDetail={detail} templates={templateOptions} sectionOptions={sectionOptions} />
    </div>
  );
}
