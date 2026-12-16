import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { SupportFlow } from "@/features/support/support-flow";
import { getCurrentUser, requireUser } from "@/lib/auth/session";
import { getSupportAssessmentSessionRepository } from "@/lib/repositories";
import { getSupportShowcase } from "@/services/support-search.service";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { loadAppSupport } from "@/services/app-support.service";
import { AppSupport } from "@/features/app-ui/app-support";

export const metadata: Metadata = pageMetadata({
  title: "중장년 취업 · 교육 지원금 찾기 | 한평생 바로취업",
  description: "놓치고 있는 취업 · 교육 지원금을 찾아보세요. 나이와 지역, 지금 상황에 맞는 정부 · 지자체 지원제도를 한 번에 확인할 수 있어요.",
  path: "/benefits",
});

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  const { start } = await searchParams;

  // 앱은 확정안 모양의 지원금 탭(features/app-ui/app-support.tsx). 손님도 소개 · 예시 카드는 볼 수 있어 로그인으로 보내지 않는다
  // (카드를 누르면 시안대로 로그인 시트 → 로그인 뒤 그 상세).
  // 손님이 "지원금 찾기"를 누르거나 ?start=1 로 오면 시안대로 그 자리에서 로그인 시트(로그인 뒤 곧바로 질문). 웹은 아래 그대로.
  if (await isAppRequest()) {
    const props = await loadAppSupport();
    return <AppSupport {...props} autoStart={start === "1"} />;
  }

  // ?start=1 은 곧바로 진단을 시작하는 경로라 로그인해야 한다.
  // 복귀 경로에서는 start 를 떼고 소개 화면으로 되돌린다. 로그인 직후 바로 문항이
  // 뜨는 대신, 소개를 확인하고 사용자가 직접 시작 버튼을 누르게 한다.
  if (start === "1") await requireUser("/benefits");

  // 소개 화면은 비로그인도 볼 수 있다. 시작하는 순간 로그인으로 보낸다.
  const user = await getCurrentUser();

  // 이미 받은 진단이 있으면 소개 화면에서 지난 결과로 가는 길을 보여준다.
  const [latestSession, showcase] = await Promise.all([
    user
      ? getSupportAssessmentSessionRepository()
          .findAll({ userId: user.id, status: "completed" })
          .then((all) => all[0])
      : undefined,
    // 소개 화면 "분야별 대표 지원제도". 읽기만 한다. 실패해도 소개 화면은 그대로 보이게.
    getSupportShowcase().catch(() => null),
  ]);
  const now = new Date();
  // 홈 첫 화면과 같은 "11.27 기준" 꼴(월.일, 한국 시간).
  const asOf = now.toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).replace(/\.\s?/g, ".").replace(/\.$/, "");

  return (
    // /draft3 색 구성 (globals.css .draft3-theme)
    <div className="draft3-theme">
      {/* ?start=1: 이미 무엇을 하려는지 아는 경로(마이페이지 등)에서 소개 화면을 건너뛴다. */}
      <SupportFlow autoStart={start === "1"} isLoggedIn={Boolean(user)} latestResultSessionId={latestSession?.id}
        showcase={showcase ? { data: showcase, asOf } : undefined}
      />
    </div>
  );
}
