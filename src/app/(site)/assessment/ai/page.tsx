import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { hasPreviewAccess } from "@/features/assessment-ai/preview-access";
import { AiAssessmentFlow } from "@/features/assessment-ai/ai-assessment-flow";
import { getAiAssessmentSetupAction } from "@/features/assessment-ai/ai-assessment-actions";

/*
  AI 맞춤 직업진단(내부 테스트). 메뉴에 걸지 않는다 — 관리자 또는 숨은 링크로 들어온 사람만.
  설계: docs/superpowers/specs/2026-12-01-ai-assessment-design.md
*/
export const metadata: Metadata = {
  title: "직업진단 | 한평생 바로취업",
  robots: { index: false, follow: false },
};

export default async function AiAssessmentPage() {
  const user = await requireUser("/assessment/ai");
  // 내부 테스트라 관리자 또는 숨은 링크(/assessment/ai/enter?key=…)로 들어온 사람만. 그 밖에는 없는 화면으로 보인다.
  if (!(await hasPreviewAccess(user.role))) notFound();
  const setup = await getAiAssessmentSetupAction();
  return (
    <div className="draft3-theme bg-white">
      <AiAssessmentFlow setup={setup} />
    </div>
  );
}
