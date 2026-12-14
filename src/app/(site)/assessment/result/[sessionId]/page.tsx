import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import { isSessionOwner } from "@/lib/auth/session-ownership";
import {
  getAssessmentResultBySession,
  getContentRecommendationsForResult,
  logAssessmentResultViewed,
} from "@/features/assessment-engine/assessment-service";
import { ResultView } from "@/features/assessment/result-view";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppAssessmentResult } from "@/features/app-ui/app-assessment-result";
import { getOccupationRepository } from "@/lib/repositories";
import { listContents } from "@/services/content.service";
import { countJobsForOccupation } from "@/services/job-search.service";
import type { CareerProfile } from "@/types";
import { assessmentKakaoPhoneTail } from "@/services/assessment-kakao.service";

export const metadata: Metadata = {
  title: "직업진단 결과 | 한평생 바로취업",
};

export default async function AssessmentResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ focus?: string }>;
}) {
  const { sessionId } = await params;
  // 마이페이지에서 특정 직업 행을 누르고 온 경우, 그 직업 카드를 열어서 보여준다.
  const { focus } = await searchParams;
  // 목록과 같은 이유로 로그인 필요. 로그인 후 이 화면으로 그대로 돌아온다.
  const user = await requireUser(`/assessment/result/${sessionId}`);
  const found = await getAssessmentResultBySession(sessionId);
  if (!found) notFound();
  const { result } = found;
  // 남의 결과는 없는 화면으로 보인다(있는지조차 알리지 않는다).
  if (!(await isSessionOwner(result))) notFound();

  /*
    조회 기록은 화면을 그리는 데 필요한 값이 아니다. 기다리면 그만큼 화면이 늦게 뜬다.
    쓰기를 걸어만 두고 넘어간다 - 실패해도 결과 화면은 보여야 한다.
  */
  void logAssessmentResultViewed(sessionId, result.userId, result.anonymousId).catch(() => {});

  // extractedProfile을 CareerProfile 모양으로 감싸 매칭 건수(highMatchCount) 계산에 재사용한다.
  const now = new Date().toISOString();
  const profileSignal = {
    id: `result-signal-${result.id}`,
    userId: result.userId ?? result.anonymousId ?? "anonymous",
    createdAt: now,
    updatedAt: now,
    ...result.extractedProfile,
  } as CareerProfile;

  const jobCounts = Object.fromEntries(
    await Promise.all(
      result.recommendations.map(async (rec) => [
        rec.occupationId,
        await countJobsForOccupation(rec.occupationName, profileSignal),
      ] as const),
    ),
  );

  const inApp = await isAppRequest();
  // 앱(웹뷰)은 확정안 결과(features/app-ui/app-assessment-result.tsx). 두 갈래 · 점수 · 공고 수는 웹과 같은 값. 앱은 직업 목록 · 콘텐츠를 쓰지 않아 그 조회 전에 돌려준다. 웹 · 모바일웹은 아래 그대로
  if (inApp) {
    // 카카오톡으로 결과 받기(12-14): 회원 본인 결과이고 번호가 있을 때만
    const kakaoPhoneTail = result.userId === user.id ? await assessmentKakaoPhoneTail(user.id).catch(() => null) : null;
    return <AppAssessmentResult sessionId={sessionId} result={result} jobCounts={jobCounts} userName={user.name} kakaoPhoneTail={kakaoPhoneTail} />;
  }

  const [occupations, contentRecs, publishedContents] = await Promise.all([
    getOccupationRepository().findAll(),
    getContentRecommendationsForResult(result),
    listContents({ status: "published" }),
  ]);
  const occupationsById = new Map(occupations.map((o) => [o.id, o]));
  /*
    앱에서는 과정 신청(결제) 페이지로 보내지 않고 상담 신청으로 보낸다(앱스토어 결제 규정).
    외부 페이지가 있는 과정의 링크를 모두 /consulting 으로 바꿔 두면 카드 · 상담받기 버튼이 그대로 상담으로 간다.
  */
  const courseUrl = (url: string) => (inApp ? "/consulting" : url);
  const courseRecs = inApp
    ? contentRecs.map((c) => (c.externalUrl ? { ...c, externalUrl: courseUrl(c.externalUrl) } : c))
    : contentRecs;
  // "준비하러 가기" 버튼·자격 요건 칩 링크용. 외부 페이지가 등록된 콘텐츠만 추린다.
  const contentUrlById = Object.fromEntries(
    publishedContents.filter((c) => c.externalUrl).map((c) => [c.id, courseUrl(c.externalUrl as string)]),
  );
  const externalCourses = publishedContents
    .filter((c) => c.externalUrl)
    .map((c) => ({ contentId: c.id, title: c.title, url: courseUrl(c.externalUrl as string) }));


  return (
    // /draft3 색 구성 (globals.css .draft3-theme): 흰 머리(PageHead) 아래 회색 바탕에 흰 카드.
    <div className="draft3-theme bg-white">
      <ResultView
        sessionId={sessionId}
        result={result}
        occupationsById={occupationsById}
        contentRecs={courseRecs}
        contentUrlById={contentUrlById}
        externalCourses={externalCourses}
        focusOccupationId={focus}
        jobCounts={jobCounts}
        userName={user.name}
      />
    </div>
  );
}
