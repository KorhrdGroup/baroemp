import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { AiAssessmentFlow } from "@/features/assessment-ai/ai-assessment-flow";
import { getAiAssessmentSetupAction } from "@/features/assessment-ai/ai-assessment-actions";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { prefillFieldAnswer } from "@/lib/app-shell/assess-view";
import { AppAssessmentFlow } from "@/features/app-ui/app-assessment-flow";

/*
  직업진단(기본 5문항 + 답에 맞춘 후속 문항 + 마무리 2문항). 2026-12-02 부터 모든 회원의 직업진단 입구가 이 화면이다.
  예전 28문항 진단의 지난 결과는 그대로 볼 수 있고, 하다 만 예전 진단은 새 진단을 끝내면 "그만둠"으로 닫는다.
  설계: docs/superpowers/specs/2026-12-01-ai-assessment-design.md
*/
export const metadata: Metadata = {
  title: "직업진단 | 한평생 바로취업",
  robots: { index: false, follow: false },
};

export default async function AiAssessmentPage({ searchParams }: { searchParams: Promise<{ field?: string | string[] }> }) {
  // 결과를 계정에 남기고 맞춤 질문에 비용이 들어 로그인한 회원만. 로그인 뒤 이 화면으로 돌아온다.
  await requireUser("/assessment/ai");
  const setup = await getAiAssessmentSetupAction();
  // 앱(웹뷰)은 확정안 질문 화면(features/app-ui/app-assessment-flow.tsx, 같은 진행 훅). 웹 · 모바일웹은 아래 그대로
  if (await isAppRequest()) {
    // ?field=: 앱 시작 화면 "지금까지 해 온 일" 빠른 고르기 — 그 답을 미리 골라 둔다
    const { field } = await searchParams;
    return <AppAssessmentFlow setup={setup} prefill={prefillFieldAnswer(setup.fixedQuestions, typeof field === "string" ? field : undefined)} />;
  }
  return (
    <div className="draft3-theme bg-white">
      <AiAssessmentFlow setup={setup} />
    </div>
  );
}
