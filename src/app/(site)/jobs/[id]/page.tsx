import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { findCareerProfileByUserId, getJobApplicationRepository, getJobRepository } from "@/lib/repositories";
import { hasMatchSignal, toJobMatchSignal } from "@/lib/jobs/job-match-signal";
import { getAnonymousCareerSignal } from "@/services/job-search.service";
import { evaluateJobFit } from "@/services/job-match.service";
import { findContentForMissingQualifications } from "@/services/job-content-recommendation.service";
import { compareUserToJobRequirements } from "@/services/job-requirement-comparison.service";
import { JobDetailView } from "@/features/jobs/job-detail-view";
import { AnnouncePointsFromUrl } from "@/features/points/points-toast";
import { isJobBookmarkedAction } from "@/features/jobs/job-actions";
import { getCurrentUser, isAdminRole, requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import { canApply } from "@/lib/employer/rules";
import { getMyDirectApplication } from "@/services/employer/direct-application.service";
import { getBlockedBusinessIds } from "@/services/employer/blocked-business.service";
import { isBlockedJob } from "@/lib/employer/blocked";
import { daysLeft, deadlineLabel, shortLocation } from "@/features/jobs/job-card";
import { AppJobDetail } from "@/features/app-ui/app-job-detail";
import { buildJobInsight } from "@/services/job-insight.service";
import { getJobAlertOffer } from "@/services/job-alert.service";
import { getJobNoticeState } from "@/services/kakao-notice.service";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { readWorkDays } from "@/features/app-ui/app-home-rows";
import { appJobCardTags } from "@/lib/app-shell/app-jobs-view";
import { appJobCoords, appJobDeadlineText, appJobHoursText, appJobSourceLabel, blankDash, type AppJobDetailData } from "@/lib/app-shell/job-detail-view";
import { labelCareerRequirement, labelQualification, labelRegion, labelWorkType } from "@/lib/labels";
import { splitSalary } from "@/lib/salary";
import { jobPlaceText } from "@/lib/employer/job-post";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const job = await getJobRepository().findById(id);
  return { title: job && !job.hiddenReason ? `${job.title} - ${job.companyName} | 한평생 바로취업` : "일자리 찾기 | 한평생 바로취업" };
}

const HIDDEN_REASON_LABEL: Record<string, string> = {
  reports: "신고 누적",
  admin: "관리자 숨김",
  business_blocked: "사업자 차단",
  owner_withdrawn: "사장님 탈퇴",
  pending_review: "게시 전 확인 중(보통 하루 안)",
};

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // 앱은 확정안 모양의 상세(features/app-ui/app-job-detail.tsx). 손님도 시안대로 공고를 본다(찜 · 지원에서 로그인 시트). 웹은 아래 그대로(로그인 필요).
  if (await isAppRequest()) return <AppDetail id={id} />;
  // 목록과 같은 이유로 로그인 필요. 로그인 후 이 화면으로 그대로 돌아온다.
  await requireUser(`/jobs/${id}`);
  const job = await getJobRepository().findById(id);
  if (!job) notFound();

  const anonymousId = (await cookies()).get("baro_anonymous_id")?.value;
  const [anonymousSignal, currentUser] = await Promise.all([getAnonymousCareerSignal(anonymousId), getCurrentUser()]);
  // 신고 · 관리자 · 차단으로 숨긴 사장님 글은 주인 · 관리자 · 테스트 계정만 본다.
  // 테스트 계정은 관리자가 회원 상세에서 켜는 profiles.is_test 로 본다(이메일 주소로 정하면 누구나 흉내 낼 수 있어서).
  // 탈퇴로 owner_user_id 가 비면 비로그인(undefined)과 같아지므로 둘 다 값이 있을 때만 주인으로 본다.
  const isOwner = Boolean(currentUser?.id && job.ownerUserId && job.ownerUserId === currentUser.id);
  let isHiddenViewer = isOwner || Boolean(currentUser && isAdminRole(currentUser.role));
  if (job.hiddenReason && !isHiddenViewer && currentUser) {
    const profile = await getProfileRepository().findById(currentUser.id).catch(() => null);
    isHiddenViewer = Boolean(profile?.isTestAccount);
  }
  if (job.hiddenReason && !isHiddenViewer) notFound();
  const isEmployerPost = job.externalSource === EMPLOYER_SOURCE;
  /*
    로그인 회원은 취업 프로필(온보딩·진단으로 채운 값)로 비교한다. 전에는 비회원용 익명 진단 신호만 봐서,
    진단을 마친 회원에게도 "직업진단을 받으면 비교해볼 수 있어요"가 떴다.
    프로필 행은 있어도 값이 비어 있으면(온보딩 건너뜀) 신호 없음으로 치고 익명 신호로 물러난다.
  */
  const memberProfile = currentUser ? ((await findCareerProfileByUserId(currentUser.id)) ?? undefined) : undefined;
  const profileSignal =
    memberProfile && hasMatchSignal(toJobMatchSignal(memberProfile)) ? memberProfile : anonymousSignal;
  const match = evaluateJobFit(profileSignal, job);
  const [isBookmarked, requirementComparison, applications, notice, canVerify] = await Promise.all([
    currentUser ? isJobBookmarkedAction(job.id) : Promise.resolve(false),
    currentUser ? compareUserToJobRequirements(currentUser.id, job) : Promise.resolve([]),
    // 회원이 이 공고에 "지원했어요"를 표시했는지. 마이페이지 5단계의 근거가 된다.
    currentUser ? getJobApplicationRepository().findAllByUser(currentUser.id).catch(() => []) : Promise.resolve([]),
    currentUser && !isOwner && !job.hiddenReason ? getJobNoticeState(currentUser.id, job.id, job.isActive ? job.applyDeadline : null) : Promise.resolve(null),
    // 휴대폰 인증 카드는 내 교육포인트 화면에 있다(웹에서는 닫혀 있어 안내하지 않는다)
    pointsVisible(),
  ]);
  // 차단한 사장님 공고는 알림을 보내지 않으므로 신청 카드도 그리지 않는다
  const noticeBlocked = isEmployerPost && isBlockedJob(job, await getBlockedBusinessIds(currentUser?.id));
  const applicationStatus = applications.find((a) => a.jobId === job.id)?.status ?? null;

  const heldQualifications = new Set(profileSignal?.heldQualifications ?? []);
  const missingQualCodes = job.preferredQualifications.filter((code) => !heldQualifications.has(code));
  const recommendedContents = await findContentForMissingQualifications(missingQualCodes);

  return (
    // /draft3 색 구성 (globals.css .draft3-theme)
    <div className="draft3-theme">
    {job.hiddenReason && (
      <p className="mx-auto mb-3 max-w-6xl rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">
        숨김 상태인 공고예요 (사유: {HIDDEN_REASON_LABEL[job.hiddenReason] ?? job.hiddenReason})
      </p>
    )}
    <JobDetailView
      job={job}
      match={match}
      recommendedContents={recommendedContents}
      hasCareerSignal={Boolean(profileSignal)}
      isAuthenticated={Boolean(currentUser)}
      isBookmarked={isBookmarked}
      requirementComparison={requirementComparison}
      applicationStatus={applicationStatus}
      notice={noticeBlocked ? null : notice}
      noticeVerifyHref={canVerify ? "/mypage/points" : null}
      inApp={await isAppRequest()}
      directApply={
        isEmployerPost
          ? {
              canApply: canApply(job, new Date()),
              hidden: Boolean(job.hiddenReason),
              isOwner,
              myStatus: currentUser ? ((await getMyDirectApplication(currentUser.id, job.id).catch(() => null))?.status ?? null) : null,
              // 이 사장님을 차단한 회원이 상세를 직접 열면 "차단한 사장님 공고예요 · 차단 풀기"(설계 4-2)
              blocked: !isOwner && isBlockedJob(job, await getBlockedBusinessIds(currentUser?.id)),
            }
          : null
      }
    />
    <AnnouncePointsFromUrl label="바로 지원" />
    </div>
  );
}

/** 숨긴 사장님 글을 볼 수 있는 사람: 주인 · 관리자 · 테스트 계정(웹 상세와 같은 기준) */
async function canSeeHidden(user: Awaited<ReturnType<typeof getCurrentUser>>, isOwner: boolean): Promise<boolean> {
  if (isOwner || (user && isAdminRole(user.role))) return true;
  if (!user) return false;
  const profile = await getProfileRepository().findById(user.id).catch(() => null);
  return Boolean(profile?.isTestAccount);
}

/**
 * 앱 상세(12/9 6차). 손님은 공고 공개 정보만 싣는다(찜 · 지원 기록은 읽지 않는다).
 * 웹 상세의 "이 공고와 내 조건 비교" · "필요한 준비" · "이력서 만들기"는 확정안에 없어 앱에서는 뺐다.
 */
async function AppDetail({ id }: { id: string }) {
  const [job, user] = await Promise.all([getJobRepository().findById(id), getCurrentUser()]);
  if (!job) notFound();
  const isOwner = Boolean(user?.id && job.ownerUserId && job.ownerUserId === user.id);
  if (job.hiddenReason && !(await canSeeHidden(user, isOwner))) notFound();
  const isEmployerPost = job.externalSource === EMPLOYER_SOURCE;

  const [isBookmarked, applications, myDirect, blocked, insight, alertOffer, notice, canVerify] = await Promise.all([
    user ? isJobBookmarkedAction(job.id) : Promise.resolve(false),
    user && !isEmployerPost ? getJobApplicationRepository().findAllByUser(user.id).catch(() => []) : Promise.resolve([]),
    user && isEmployerPost ? getMyDirectApplication(user.id, job.id).catch(() => null) : Promise.resolve(null),
    isEmployerPost ? getBlockedBusinessIds(user?.id) : Promise.resolve(new Set<string>() as ReadonlySet<string>),
    // 12/11 시안 "이 일자리 합격 준비". 실패해도 상세는 그대로 연다
    buildJobInsight(job, user?.id ?? null).catch(() => null),
    // 12-14: 지원한 뒤 권할 카카오톡 공고 알림(이미 켰거나 번호가 없으면 null). 실패해도 상세는 그대로
    // 공고 지역은 실제 위치가 적힌 공고일 때만 대신 쓴다(지역 없는 공고는 저장소가 "seoul"로 채워 구분이 안 된다, Opus 리뷰)
    user ? getJobAlertOffer(user.id, job.regionSigungu || job.address ? job.region : null).catch(() => null) : Promise.resolve(null),
    user && !isOwner && !job.hiddenReason ? getJobNoticeState(user.id, job.id, job.isActive ? job.applyDeadline : null) : Promise.resolve(null),
    pointsVisible(),
  ]);

  const salary = splitSalary(job);
  const left = daysLeft(job);
  const label = deadlineLabel(left);
  const data: AppJobDetailData = {
    id: job.id,
    title: job.title,
    company: job.companyName,
    location: shortLocation(job),
    tags: appJobCardTags({
      workTypeLabel: job.workType ? labelWorkType(job.workType) : "",
      jobCategory: job.jobCategory,
      companyName: job.companyName,
      beginner: job.isBeginnerFriendly,
    }),
    deadline: label,
    urgent: left !== null && left >= 0 && left <= 7,
    closed: (left !== null && left < 0) || !job.isActive,
    pay: [salary.typeLabel, salary.amount].filter(Boolean).join(" "),
    days: readWorkDays(job.workDays),
    hours: appJobHoursText(job.workHours),
    // 사장님 공고는 도로명 뒤에 상세 주소(동 · 호수 · 층)를 붙인다(0122)
    place: (job.address ? jobPlaceText(job.address, job.addressDetail) : job.locationDetail) ?? [labelRegion(job.region), job.regionSigungu].filter(Boolean).join(" "),
    coords: appJobCoords(job.lat, job.lng),
    category: job.jobCategory,
    workType: blankDash(job.workType ? labelWorkType(job.workType) : ""),
    career: blankDash(labelCareerRequirement(job.careerRequirement)),
    education: blankDash(job.educationRequirement),
    deadlineText: appJobDeadlineText(job.applyDeadline, label),
    qualifications: job.preferredQualifications.map((code) => labelQualification(code)).join(" · "),
    sourceLabel: appJobSourceLabel(job.externalSource),
    description: job.description ?? "",
    qualificationRequirements: job.qualificationRequirements ?? "",
    requirements: isEmployerPost ? (job.requirements ?? "") : "",
    externalSource: job.externalSource,
    sourceUrl: job.sourceUrl,
    // 사장님 담당자 이름은 웹처럼 회원에게만(앱 손님 · UA 만 바꾼 웹 손님에게 싣지 않는다, 12/9 리뷰)
    contactName: isEmployerPost && user ? job.contactName : undefined,
    hiddenLabel: job.hiddenReason ? (HIDDEN_REASON_LABEL[job.hiddenReason] ?? job.hiddenReason) : undefined,
  };
  return (
    <AppJobDetail
      job={data}
      insight={insight}
      alertOffer={alertOffer}
      notice={isEmployerPost && isBlockedJob(job, blocked) ? null : notice}
      noticeVerifyHref={canVerify ? "/mypage/points" : null}
      viewerId={user?.id ?? null}
      isBookmarked={isBookmarked}
      applied={applications.some((a) => a.jobId === job.id)}
      hired={applications.some((a) => a.jobId === job.id && a.status === "hired")}
      directApply={
        isEmployerPost
          ? {
              canApply: canApply(job, new Date()),
              hidden: Boolean(job.hiddenReason),
              isOwner,
              myStatus: myDirect?.status ?? null,
              blocked: !isOwner && isBlockedJob(job, blocked),
            }
          : null
      }
    />
  );
}
