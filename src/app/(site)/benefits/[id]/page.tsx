import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getSupportAssessmentSessionRepository, getSupportProgramRepository } from "@/lib/repositories";
import { resolveSupportMatchProfile } from "@/services/support-search.service";
import { evaluateSupportEligibility, type SupportMatchDetail } from "@/services/support-eligibility.service";
import { toSupportMatchProfile } from "@/services/support-assessment.service";
import { getRelatedContentForSupportProgram } from "@/services/support-interest.service";
import { SupportDetailView } from "@/features/support/support-detail-view";
import { isSupportBookmarkedAction } from "@/features/support/support-actions";
import { findCareerProfileByUserId } from "@/lib/repositories";
import { getCurrentUser, requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { labelOrganization, labelRegion } from "@/lib/labels";
import { resolveOrganizationLogo } from "@/lib/support/organization-logo";
import { AppSupportDetail } from "@/features/app-ui/app-support-detail";
import { APP_SUPPORT_DETAIL_FIELDS, type AppSupportDetailProgram } from "@/lib/app-shell/support-view";
import type { Region } from "@/types";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const program = await getSupportProgramRepository().findById(id);
  // 앱 손님에게 공개 중이 아닌 제도는 제목을 싣지 않는다(화면은 404 인데 탭 제목에 이름이 보였다, 12/9 리뷰). 웹 · 회원은 그대로
  const open =
    program &&
    ((program.isActive && program.status === "published") || !(await isAppRequest()) || Boolean(await getCurrentUser()));
  return {
    title: open ? `${program.title} | 한평생 바로취업` : "지원제도 | 한평생 바로취업",
  };
}

export default async function SupportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // 앱은 확정안 모양의 상세(features/app-ui/app-support-detail.tsx). 손님도 시안대로 상세를 본다("내 조건과 비교" · 찜에서 로그인 시트). 웹은 아래 그대로(로그인 필요).
  if (await isAppRequest()) return <AppDetail id={id} />;
  // 목록과 같은 이유로 로그인 필요. 로그인 후 이 화면으로 그대로 돌아온다.
  await requireUser(`/benefits/${id}`);
  const program = await getSupportProgramRepository().findById(id);
  if (!program) notFound();

  const anonymousId = (await cookies()).get("baro_anonymous_id")?.value;
  const currentUser = await getCurrentUser();
  /*
    "내 조건과 비교"는 지원금 찾기 결과 목록과 같은 기준이어야 한다. 목록의 맞은 조건은 마지막으로 마친 지원금 진단 답변으로 셈하므로,
    그 진단이 있으면 같은 답변으로 비교한다. 취업 프로필(희망 조건)로 셈하면 나이 · 지역이 진단 때와 달라
    목록은 "나이 맞음", 상세는 "연령 조건 부족"처럼 서로 어긋났다. 진단이 없을 때만 취업 프로필로 셈한다.
  */
  const latestSupportSession = currentUser
    ? (await getSupportAssessmentSessionRepository().findAll({ userId: currentUser.id, status: "completed" }))[0]
    : undefined;
  const matchProfile = latestSupportSession
    ? toSupportMatchProfile(latestSupportSession.answers)
    : await resolveSupportMatchProfile(currentUser?.id, anonymousId);
  const match = matchProfile ? await evaluateSupportEligibility(program, matchProfile) : null;

  const careerProfile = currentUser ? ((await findCareerProfileByUserId(currentUser.id)) ?? undefined) : undefined;
  const recommendedContents = await getRelatedContentForSupportProgram(program, careerProfile);
  const isBookmarked = currentUser ? await isSupportBookmarkedAction(program.id) : false;

  return (
    <SupportDetailView
      program={program}
      match={match}
      recommendedContents={recommendedContents}
      hasMatchSignal={Boolean(matchProfile)}
      isAuthenticated={Boolean(currentUser)}
      isBookmarked={isBookmarked}
    />
  );
}

/**
 * 앱 상세. 회원의 "내 조건과 비교"는 아래 웹 상세와 같은 계산(마지막 지원금 찾기 답, 없으면 취업 프로필).
 * 손님은 제도 공개 정보만 싣는다: 이 기기 비회원 번호(쿠키)로 매칭하지 않고, 찜 여부도 읽지 않는다.
 */
async function AppDetail({ id }: { id: string }) {
  const user = await getCurrentUser();
  const program = await getSupportProgramRepository().findById(id);
  // findById 는 상태를 거르지 않는다. 손님은 지금 공개 중(활성 · 게시)인 제도만 — 회원은 웹처럼 찜해 둔 끝난 제도도 연다(12/9 리뷰)
  if (!program || (!user && (!program.isActive || program.status !== "published"))) notFound();
  let match: SupportMatchDetail | null = null;
  let isBookmarked = false;
  if (user) {
    const latest = (await getSupportAssessmentSessionRepository().findAll({ userId: user.id, status: "completed" }))[0];
    const matchProfile = latest ? toSupportMatchProfile(latest.answers) : await resolveSupportMatchProfile(user.id, undefined);
    [match, isBookmarked] = await Promise.all([
      matchProfile ? evaluateSupportEligibility(program, matchProfile) : null,
      isSupportBookmarkedAction(program.id),
    ]);
  }
  const organization = program.organizationName ?? program.organization;
  return (
    <AppSupportDetail
      program={Object.fromEntries(APP_SUPPORT_DETAIL_FIELDS.map((k) => [k, program[k]])) as AppSupportDetailProgram}
      orgName={labelOrganization(organization)}
      logo={resolveOrganizationLogo(organization)}
      regionText={program.regionScope === "national" || !program.regionScope ? "전국" : (labelRegion(program.regionScope as Region) ?? program.regionScope)}
      match={match}
      isBookmarked={isBookmarked}
      signedIn={Boolean(user)}
    />
  );
}
