import type { CurrentUser } from "@/lib/auth/session";
import { getCoverLetterSectionRepository, getResumeTemplateRepository } from "@/lib/repositories";
import { listResumesForUser, MAX_RESUMES_PER_USER, RESUME_LIMIT_MESSAGE } from "@/services/resume.service";
import { COVER_LETTER_LIMIT_MESSAGE, listCoverLettersForUser, MAX_COVER_LETTERS_PER_USER } from "@/services/cover-letter.service";
import { listExperienceBankForUser } from "@/services/experience-bank.service";
import { AppResumeScreen } from "./app-resume-screen";

/*
  앱 전용 이력서 탭 첫 화면 — 확정안(draft/app-home 의 /zz-home/final resume.tsx ResumeHome · cover-letter.tsx, 12/9 13:58~14:44). 웹 이력서(/resume)는 그대로.
  (site)/resume/page.tsx 가 앱 요청(isAppRequest)일 때만 그린다. 로그인은 page 가 requireUser 로 이미 확인했다(앱 손님은 아래 탭에서 로그인 시트).
  순서: 머리(이력서) → AI 점검 카드 → 내 이력서(대표 맨 앞 · 남은 % 딱지 · ⋯ 대표 바꾸기 · 삭제) + 새 이력서 → 내 자기소개서 → 내 경험뱅크.
  여기서는 데이터만 모으고, 화면 · 시트는 app-resume-screen.tsx(목록 · 메뉴) · app-resume-review.tsx(AI 점검) · app-resume-preview.tsx(미리보기) · app-resume-docs.tsx(자기소개서 · 경험뱅크).
  데이터 · 저장은 웹과 같다(listResumesForUser · setPrimaryResumeAction · deleteResumeAction · reviewResumeAiAction · 경험뱅크 액션).
  새 이력서는 운영 작성 시작 화면(/resume/new). 자기소개서 쓰기 · 고치기(/cover-letter/new · /cover-letter/[id]/edit)는 앱에서 앱 화면(10차 2단계).
*/
export async function AppResumeHome({ user }: { user: CurrentUser }) {
  const [resumes, templates, coverLetters, experiences] = await Promise.all([
    listResumesForUser(user.id),
    getResumeTemplateRepository().findAll({ status: "active" }),
    listCoverLettersForUser(user.id),
    listExperienceBankForUser(user.id),
  ]);
  // 자기소개서 카드의 "N문항만 더 채우면 완성": 문항 수와 쓴 문항 수(목록에는 없어 자기소개서마다 읽는다, 최대 20개). 못 읽으면 0/0
  const letters = await Promise.all(
    coverLetters.map(async (cl) => {
      const sections = await getCoverLetterSectionRepository()
        .getSections(cl.id)
        .catch(() => []);
      return {
        id: cl.id,
        title: cl.title,
        total: sections.length,
        filled: sections.filter((s) => s.content?.trim()).length,
        updatedAt: cl.updatedAt,
      };
    }),
  );

  return (
    <AppResumeScreen
      resumes={resumes.map((r) => ({
        id: r.id,
        title: r.title,
        desiredJobTitle: r.desiredJobTitle,
        updatedAt: r.updatedAt,
        completeness: r.completeness,
        isPrimary: r.isPrimary,
        templateId: r.templateId,
      }))}
      resumeAtLimit={resumes.length >= MAX_RESUMES_PER_USER}
      resumeLimitText={RESUME_LIMIT_MESSAGE}
      agents={[...templates]
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((t) => ({ id: t.id, code: t.code, name: t.name, description: t.description }))}
      letters={letters}
      letterAtLimit={coverLetters.length >= MAX_COVER_LETTERS_PER_USER}
      letterLimitText={COVER_LETTER_LIMIT_MESSAGE}
      experiences={experiences}
    />
  );
}
