import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getCoverLetterRepository, getCoverLetterTemplateRepository, getResumeRepository } from "@/lib/repositories";
import { getCoverLetterDetail } from "@/services/cover-letter.service";
import { listExperienceBankForUser } from "@/services/experience-bank.service";
import { buildQuestionCatalog } from "@/lib/cover-letter/questions";
import { CoverLetterEditor } from "@/features/cover-letter/cover-letter-editor";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppCoverLetterEdit } from "@/features/app-ui/app-cover-letter-edit";

export const metadata: Metadata = {
  title: "자기소개서 편집 | 한평생 바로취업",
};

export default async function CoverLetterEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/cover-letter/${id}/edit`);

  const coverLetter = await getCoverLetterRepository().findById(id);
  if (!coverLetter || coverLetter.userId !== user.id) notFound();

  const [detail, experienceBank, templates, linkedResume] = await Promise.all([
    getCoverLetterDetail(id),
    listExperienceBankForUser(user.id),
    // 문항을 통째로 바꿀 때 고를 목록. 작성 시작 화면과 같은 목록을 쓴다.
    getCoverLetterTemplateRepository().findAll({ status: "active" }),
    // 문서에 찍을 지원자 이름. 연결된 이력서에 적어둔 이름을 먼저 쓴다.
    coverLetter.resumeId ? getResumeRepository().findById(coverLetter.resumeId) : Promise.resolve(null),
  ]);
  if (!detail) notFound();

  // 연결된 이력서가 본인 것일 때만 그 이름을 쓴다(예전에 남의 이력서 id 가 붙어 저장됐어도 이름이 새지 않게)
  const ownResume = linkedResume?.userId === user.id ? linkedResume : null;
  const applicantName = ownResume?.name?.trim() || user.name?.trim() || undefined;

  // 앱(웹뷰)은 확정안 자기소개서 고치기(features/app-ui/app-cover-letter-edit.tsx). 웹 · 모바일웹은 아래 편집기 그대로
  if (await isAppRequest()) {
    return <AppCoverLetterEdit initialDetail={detail} experienceBank={experienceBank} applicantName={applicantName} />;
  }

  return (
    // 흰 머리 아래 회색 바탕에 흰 카드(테두리 · 그림자 없음). /draft3 색 구성 (globals.css .draft3-theme).
    <div className="draft3-theme min-h-screen bg-baro-page">
      {/* 화면 머리와 두 칸 짜임(폭 · 여백)은 편집기가 직접 잡는다 - 머리는 화면 끝까지, 본문은 max-w-7xl. */}
      <CoverLetterEditor
        initialDetail={detail}
        experienceBank={experienceBank}
        catalog={buildQuestionCatalog(templates)}
        applicantName={applicantName}
      />
    </div>
  );
}
