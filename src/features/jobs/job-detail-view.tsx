import Link from "next/link";
import { CheckCircle2, ExternalLink, FileText, HelpCircle, XCircle, type LucideIcon } from "lucide-react";
import { PageHead } from "@/components/layout/page-head";
import { isMidlifeRecommended } from "./job-card";
import { cn } from "@/lib/utils";
import { formatSalary } from "@/lib/salary";
import { labelCareerRequirement, labelQualification, labelRegion, labelWorkType } from "@/lib/labels";
import { JobApplyButton } from "./job-apply-button";
import { JobApplicationStatusControl } from "./job-application-status-control";
import { JobBookmarkButton } from "./job-bookmark-button";
import { JobNoticeCard } from "./job-notice-card";
import type { JobNoticeState } from "@/services/kakao-notice.service";
import { JobViewTracker } from "./job-view-tracker";
import { CancelApplyButton } from "@/features/employer/cancel-apply-button";
import { BlockEmployerButton, UnblockEmployerButton } from "@/features/employer/block-employer-button";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";
import type { CareerContent, Job, JobApplicationStatus } from "@/types";
import type { JobMatchDetail } from "@/services/job-match.service";
import type { JobRequirementComparisonItem } from "@/services/job-requirement-comparison.service";
import { formatTelUrl } from "@/lib/utils/phone";
import { jobPlaceText } from "@/lib/employer/job-post";
import { JobDescription } from "./job-description";


/**
 * "이 공고와 내 조건 비교" 묶음.
 * 초록은 갖춘 것, 주황은 공고 원문만으로 판단이 안 되는 것, 빨강은 모자란 것.
 */
/**
 * evaluateJobFit 이 희망 조건과 함께 담는, 공고 요건 성격의 고정 라벨.
 * 아래 "공고가 요구하는 것" 묶음이 필수/우대까지 붙여 더 자세히 보여주므로
 * 위 "희망 근무조건"에서는 뺀다.
 *
 * 요건 이름이 그대로 들어오는 항목은 requirementNames 로 따로 거른다.
 * "경력무관/신입가능" 은 요건 목록에 없어 여기 넣지 않는다 - 빼면 아무 데서도 안 보인다.
 */
const REQUIREMENT_ECHOES = new Set(["운전 가능 여부", "필요 자격"]);

const COMPARISON_GROUPS = [
  {
    key: "fulfilled",
    label: "충족",
    icon: CheckCircle2,
    box: "bg-emerald-50",
    head: "text-emerald-700",
  },
  {
    key: "needsCheck",
    label: "확인 필요",
    icon: HelpCircle,
    box: "bg-orange-50",
    head: "text-orange-600",
  },
  {
    key: "lacking",
    label: "부족",
    icon: XCircle,
    box: "bg-rose-50",
    head: "text-rose-600",
  },
] as const satisfies readonly {
  key: "fulfilled" | "needsCheck" | "lacking";
  label: string;
  icon: LucideIcon;
  box: string;
  head: string;
}[];

/**
 * 요건 행의 상태 표시.
 * 바탕색은 위 "희망 근무조건" 카드와 같은 계열을 쓴다. 회색 바탕에 글자만
 * 색을 넣으면 줄을 하나씩 읽어야 상태를 알 수 있다.
 */

/**
 * 못 갖춘 자격의 준비 경로.
 * 자격 종류(qualifications.type)에 따라 안내처가 다르다.
 * 경험·스킬처럼 자격이 연결되지 않은 요건과 운전면허(OTHER)는 안내하지 않는다.
 */
const QUALIFICATION_PREP_URL: Record<string, string> = {
  NATIONAL_LICENSE: "https://www.hancyber.co.kr/main/main.asp",
  PRIVATE_CERTIFICATE: "https://www.korhrd.co.kr/",
};

function prepUrlFor(item: JobRequirementComparisonItem): string | undefined {
  // 못 갖춘 것이 확인된 경우에만 권한다. 아직 모르는 자격까지 권하면
  // 이미 가진 사람에게도 "따세요"라고 하는 셈이 된다.
  if (item.userStatus !== "NOT_SATISFIED") return undefined;
  return item.qualificationType ? QUALIFICATION_PREP_URL[item.qualificationType] : undefined;
}

const REQUIREMENT_STATUS_STYLE: Record<
  string,
  { icon: LucideIcon; label: string; className: string; box: string }
> = {
  // 상태 뜻이 있는 색이라 두 파랑으로 바꾸지 않는다. 회색 띠 위라 반투명 대신 꽉 찬 옅은 색.
  SATISFIED: { icon: CheckCircle2, label: "충족", className: "text-emerald-700", box: "bg-emerald-50" },
  NOT_SATISFIED: { icon: XCircle, label: "미충족", className: "text-rose-600", box: "bg-rose-50" },
  CHECK_REQUIRED: { icon: HelpCircle, label: "확인필요", className: "text-orange-600", box: "bg-orange-50" },
  UNKNOWN: { icon: HelpCircle, label: "확인필요", className: "text-orange-600", box: "bg-orange-50" },
};

/** 모집 요강 표의 한 줄. 정부 누리집 공고처럼 왼쪽 회색 칸에 항목 이름, 오른쪽에 값. 값이 없으면("-" 포함) 줄째 뺀다. */
function InfoRow({ label, value }: { label: string; value?: string }) {
  if (!value || value === "-") return null;
  return (
    /* 줄이 빽빽해 보여 위아래 · 양옆을 넉넉하게(20px · 24~28px). 항목 이름과 값은 첫 줄 높이를 맞춘다. */
    <div className="grid grid-cols-[6.5rem_1fr] items-baseline sm:grid-cols-[9rem_1fr]">
      <dt className="py-5 pl-5 text-body-2 font-semibold text-slate-600 sm:pl-7">{label}</dt>
      <dd className="py-5 pr-5 pl-3 text-body-1 leading-relaxed font-medium break-keep text-slate-900 sm:pr-7 sm:pl-4">{value}</dd>
    </div>
  );
}

/** 상세 화면의 한 구역: 제목 + 내용. 구역끼리는 간격으로만 나눈다. */
function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-title-3 font-bold text-slate-900">{title}</h2>
      {description && <p className="mt-1 text-body-3 font-medium text-slate-600">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** 공고 출처 이름. */
function jobSourceLabel(source?: string): string {
  if (source === "work24") return "고용24";
  if (source === "ssis_welfare") return "한국사회보장정보원(사회복지시설)";
  if (source === EMPLOYER_SOURCE) return "사장님 직접";
  return "외부";
}

/** 사장님 직접 공고의 지원 · 신고 · 차단 상태. blocked = 보는 회원이 이 사장님을 차단함(설계 4-2). */
export interface DirectApplyState {
  canApply: boolean;
  myStatus: string | null;
  hidden: boolean;
  isOwner: boolean;
  blocked?: boolean;
}

export function JobDetailView({
  job,
  match,
  recommendedContents,
  hasCareerSignal,
  isAuthenticated,
  isBookmarked,
  requirementComparison,
  applicationStatus = null,
  inApp = false,
  directApply = null,
  notice = null,
  noticeVerifyHref = null,
}: {
  job: Job;
  match: JobMatchDetail | null;
  recommendedContents: CareerContent[];
  hasCareerSignal: boolean;
  isAuthenticated?: boolean;
  isBookmarked?: boolean;
  requirementComparison?: JobRequirementComparisonItem[];
  /** 회원이 이 공고에 표시한 지원 상태. 로그인 회원에게만 표시 줄을 그린다. */
  applicationStatus?: JobApplicationStatus | null;
  /** 앱 안에서 열었는지. 앱은 교육 판매 사이트로 바로 보내지 않고 상담 신청으로 잇는다(애플 심사 3.1.1). */
  inApp?: boolean;
  /** 사장님이 직접 올린 공고면 채운다(바로 지원 · 신고). 고용24 등 외부 공고는 null. */
  directApply?: DirectApplyState | null;
  /** 카카오톡 알림 신청 상태(마감 전 · 진행 상황). 없으면 카드를 그리지 않는다 */
  notice?: JobNoticeState | null;
  noticeVerifyHref?: string | null;
}) {
  const showRequirements = Boolean(isAuthenticated && requirementComparison && requirementComparison.length > 0);

  /*
    "희망 근무조건"에서 요구조건 묶음이 이미 말해주는 항목을 뺀다.
    evaluateJobFit 은 희망 조건(지역·급여·근무형태)과 공고 요건(운전·자격)을 한 배열에
    섞어 담는데, 요건 쪽은 아래 묶음이 필수/우대까지 붙여 더 자세히 보여준다.
  */
  const requirementNames = new Set(requirementComparison?.map((r) => r.requirementName) ?? []);
  const isPreferenceItem = (text: string) =>
    !REQUIREMENT_ECHOES.has(text) && !requirementNames.has(text);

  const preferenceItems = {
    fulfilled: match?.fulfilled.filter(isPreferenceItem) ?? [],
    needsCheck: match?.needsCheck.filter(isPreferenceItem) ?? [],
    lacking: match?.lacking.filter(isPreferenceItem) ?? [],
  };

  // 비어 있지 않은 묶음만. 개수에 따라 열 수가 달라진다.
  const visibleComparisons = COMPARISON_GROUPS.filter((g) => preferenceItems[g.key].length > 0);

  const tags = [
    job.isBeginnerFriendly ? "신입가능" : null,
    isMidlifeRecommended(job) ? "중장년 추천" : null,
    job.externalSource ? `출처 · ${jobSourceLabel(job.externalSource)}` : null,
  ].filter((t): t is string => Boolean(t));

  return (
    // 세부 화면 공통 바탕: 위치 줄과 큰 제목 아래 회색 띠 위에 흰 판(/draft3). 지원 동작은 하단에 고정한다.
    <div className="bg-white">
      <JobViewTracker jobId={job.id} matchScore={match?.score} />
      <PageHead icon="jobs"
        crumbs={[{ label: "일자리 찾기", href: "/jobs" }, { label: "공고 상세" }]}
        title={<span className="text-balance">{job.title}</span>}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span>{job.companyName}</span>
            {tags.map((t) => (
              <span key={t} className="rounded-full bg-white px-2.5 py-0.5 text-body-3 font-medium text-slate-700">
                {t}
              </span>
            ))}
          </span>
        }
      />

    <div className="bg-baro-page">
    {directApply?.blocked && (
      <div className="mx-auto max-w-7xl px-4.5 pt-6 lg:px-8">
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-amber-50 px-5 py-4 text-body-2 font-semibold text-amber-900">
          차단한 사장님 공고예요. 목록 · 지도 · 알림에는 나오지 않아요.
          <UnblockEmployerButton jobId={job.id} />
        </p>
      </div>
    )}
    {/* 넓은 화면은 2단: 왼쪽 본문, 오른쪽에 따라 내려오는 요약 카드(지원 · 찜 단추 포함). 머리글 폭(1280px)을 다 채운다. */}
    <div className="mx-auto max-w-7xl px-4.5 pb-10 lg:grid lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:items-start lg:gap-8 lg:px-8">
     <div className="max-w-3xl lg:max-w-none">
      <Section title="모집 요강">
        {/* 테두리 표 대신 흰 판 + 옅은 줄로 나눈다 (/draft3 구성). */}
        <dl className="divide-y divide-slate-100 overflow-hidden rounded-card bg-white">
          <InfoRow
            label="근무지역"
            value={(job.address ? jobPlaceText(job.address, job.addressDetail) : job.locationDetail) ?? [labelRegion(job.region), job.regionSigungu].filter(Boolean).join(" ")}
          />
          <InfoRow label="급여" value={formatSalary(job)} />
          <InfoRow label="고용형태" value={labelWorkType(job.workType)} />
          <InfoRow label="경력조건" value={labelCareerRequirement(job.careerRequirement)} />
          <InfoRow label="학력" value={job.educationRequirement} />
          <InfoRow label="근무시간" value={[job.workHours, job.workDays].filter(Boolean).join(" · ") || undefined} />
          <InfoRow label="마감일" value={job.applyDeadline ? job.applyDeadline.slice(0, 10) : "상시채용"} />
        </dl>
      </Section>

      {job.preferredQualifications.length > 0 && (
        <Section title="우대·필요 자격">
          <div className="flex flex-wrap gap-2">
            {job.preferredQualifications.map((code) => (
              <span key={code} className="rounded-full bg-white px-3 py-1.5 text-body-3 font-semibold text-baro-blue">
                {labelQualification(code)}
              </span>
            ))}
          </div>
        </Section>
      )}

      <Section title="상세 설명">
        <div className="rounded-card bg-white p-5 sm:p-6">
          <JobDescription text={job.description} className="text-body-2-reading font-medium text-slate-800" />
          {job.qualificationRequirements && (
            <p className="mt-3 text-body-3 font-medium whitespace-pre-line text-slate-600">
              필요 자격요건: {job.qualificationRequirements}
            </p>
          )}
        </div>
      </Section>

      {directApply && job.requirements && (
        <Section title="우대 사항">
          <div className="rounded-card bg-white p-5 sm:p-6">
            <p className="text-body-2-reading font-medium whitespace-pre-line text-slate-800">{job.requirements}</p>
          </div>
        </Section>
      )}

      {/*
        희망 조건과 공고 요구조건을 한 묶음에 담는다.
        예전에는 두 섹션으로 나뉘어 있었는데 재료가 다를 뿐(프로필 매칭 vs 원문 요건 추출)
        "운전 가능 여부" 같은 항목이 양쪽에 나와 같은 말을 두 번 했다.
      */}
      {(match || showRequirements) && (
        <Section title="이 공고와 내 조건 비교" description="희망하신 근무조건과 공고가 요구하는 조건을 함께 봤어요.">
          {/* 위 구역들처럼 흰 판에 담는다. 연한 초록 · 분홍 상자가 회색 바탕에 바로 놓이면 밝기가 비슷해 경계와 글자가 흐려 보였다. */}
          <div className="rounded-card bg-white p-5 sm:p-6">
          {visibleComparisons.length > 0 && match && (
            <div>
              <p className="text-body-3 font-semibold text-slate-700">희망 근무조건</p>
              <div className={cn("mt-2 grid gap-3", visibleComparisons.length > 1 && "sm:grid-cols-2")}>
                {visibleComparisons.map(({ key, label, icon: Icon, box, head }) => (
                  <div key={key} className={cn("rounded-xl p-4", box)}>
                    <p className={cn("flex items-center gap-1.5 text-body-3 font-semibold", head)}>
                      <Icon className="size-4" /> {label}
                    </p>
                    <ul className="mt-2 space-y-1 text-body-3 font-medium text-slate-700">
                      {preferenceItems[key].map((f) => (
                        <li key={f}>· {f}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showRequirements && (
            <div className={cn(visibleComparisons.length > 0 && match && "mt-5")}>
              <p className="text-body-3 font-semibold text-slate-700">공고 요구조건</p>
              <div className="mt-2 space-y-2">
                {requirementComparison!.map((item) => {
                  const style = REQUIREMENT_STATUS_STYLE[item.userStatus] ?? REQUIREMENT_STATUS_STYLE.UNKNOWN;
                  const Icon = style.icon;
                  const prepUrl = prepUrlFor(item);
                  return (
                    <div
                      key={item.requirementId}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl px-4 py-3 text-body-3",
                        style.box,
                      )}
                    >
                      <span className="font-semibold text-slate-800">
                        {item.requirementName}
                        <span className="ml-1.5 text-caption-1 font-medium text-slate-600">
                          {item.jobLevel === "REQUIRED" ? "필수" : item.jobLevel === "PREFERRED" ? "우대" : "언급"}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        {/* 못 갖춘 자격은 취득 경로를 바로 열어준다. 외부 사이트라 새 창으로.
                            앱은 교육 과정 판매 사이트로 보내면 애플 심사(앱 밖 디지털 상품 구매 유도)에 걸려 상담 신청으로 잇는다. */}
                        {prepUrl && inApp && (
                          <Link
                            href="/consulting"
                            className="relative tap-44 flex items-center gap-1 rounded-full bg-white px-3 py-1 text-caption-1 font-semibold text-slate-700"
                          >
                            자격 상담받기
                          </Link>
                        )}
                        {prepUrl && !inApp && (
                          <a
                            href={prepUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="relative tap-44 flex items-center gap-1 rounded-full bg-white px-3 py-1 text-caption-1 font-semibold text-slate-700"
                          >
                            자격 준비하기
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                        <span className={cn("flex items-center gap-1 font-semibold", style.className)}>
                          <Icon className="size-4" />
                          {style.label}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
        </Section>
      )}

      {!match && !hasCareerSignal && (
        <div className="mt-10 flex flex-col items-start gap-3 rounded-card bg-baro-blue-50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <p className="text-body-2 font-semibold break-keep text-slate-800">직업진단을 받으면 이 공고와 내 조건을 비교해볼 수 있어요.</p>
          <Link
            href="/assessment"
            className="inline-flex h-11 shrink-0 items-center rounded-xl bg-atomic-blue-600 px-5 text-body-3 font-semibold text-white"
          >
            내게 맞는 직업 찾기
          </Link>
        </div>
      )}

      {recommendedContents.length > 0 && (
        <Section title="이 공고에 필요한 준비" description="이 공고와 관련된 자격/교육 과정이에요.">
          <div className="grid gap-3 sm:grid-cols-2">
            {recommendedContents.map((content) => (
              <div key={content.id} className="rounded-card bg-white p-5">
                <p className="text-body-2 font-semibold text-slate-900">{content.title}</p>
                <p className="mt-1 text-body-3 font-medium text-slate-600">{content.summary ?? content.shortDescription}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Link
        href={`/resume/new?job=${job.id}`}
        className="mt-10 flex h-12 items-center justify-center gap-2 rounded-xl bg-white text-body-2 font-semibold text-slate-800"
      >
        <FileText className="size-4" />이 공고에 맞는 이력서 만들기
      </Link>

      {/*
        지원은 외부 사이트에서 이뤄져 우리가 알 수 없다. 지원하고 돌아온 회원이 여기서 직접 표시하면
        마이페이지 5단계가 완료로 바뀐다. 목록을 늘어놓는 대신 공고마다 이 한 줄이 기록 자리다.
      */}
      {/* 넓은 화면에서는 지원 단추 옆(오른쪽 요약 카드)에 두므로 여기서는 좁은 화면만. */}
      {!directApply && isAuthenticated && (
        <section className="mt-4 flex flex-col lg:hidden gap-3 rounded-card bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <p className="text-body-2 font-semibold text-slate-900">이 공고에 지원하셨나요?</p>
            <p className="mt-0.5 text-body-3 font-medium text-slate-600">표시해 두면 마이페이지 취업 절차에 기록돼요. 면접·취업까지 이어지면 단계를 올려 주세요.</p>
          </div>
          <JobApplicationStatusControl jobId={job.id} status={applicationStatus} />
        </section>
      )}

      <JobNoticeCard
        jobId={job.id}
        state={notice}
        applied={!directApply && applicationStatus !== null && applicationStatus !== "hired"}
        verifyHref={noticeVerifyHref}
        className="mt-4"
      />

      {job.sourceUrl && (
        <p className="mt-6 text-center text-body-3 font-medium text-slate-600">
          이 공고는 {jobSourceLabel(job.externalSource)}에서 제공한 정보입니다.{" "}
          {job.sourceUrl.startsWith("tel:")
            ? `지원 방법은 위 내용을 보시고 시설${formatTelUrl(job.sourceUrl) ? `(${formatTelUrl(job.sourceUrl)})` : ""}에 전화로 문의해 주세요.`
            : "지원 시 원본 페이지로 이동합니다."}
        </p>
      )}

      {directApply && (
        <div className="mt-6 space-y-2 text-center text-body-3 font-medium text-slate-600">
          <p>사장님이 바로취업에 직접 올린 공고예요. {job.companyName}{job.contactName ? ` · 담당 ${job.contactName}` : ""}</p>
          {!directApply.isOwner && (
            <p className="flex flex-wrap items-start justify-center gap-x-4 gap-y-2">
              <Link href={`/jobs/${job.id}/report`} className="font-semibold text-slate-500 underline">거짓 공고 신고</Link>
              {isAuthenticated && !directApply.blocked && <BlockEmployerButton jobId={job.id} />}
            </p>
          )}
        </div>
      )}

      {/* 하단 고정 CTA가 마지막 내용을 가리지 않도록 비워둔다. 넓은 화면은 CTA가 오른쪽 카드에 있어 필요 없다. */}
      <div className="h-24 lg:hidden" />
     </div>

     {/* ── 넓은 화면 오른쪽 요약 카드: 첫 구역 제목 높이에서 시작해 화면을 내려도 따라온다. ── */}
     <aside className="sticky top-24 mt-10 hidden lg:block">
      <div className="rounded-card bg-white p-6">
        <p className="text-body-3 font-semibold text-slate-600">급여</p>
        <p className="mt-1 text-title-3 font-bold break-keep text-slate-900">{formatSalary(job)}</p>
        <dl className="mt-5 space-y-3 text-body-3">
          {[
            ["마감일", job.applyDeadline ? job.applyDeadline.slice(0, 10) : "상시채용"],
            ["고용형태", labelWorkType(job.workType)],
            ["근무지역", [labelRegion(job.region), job.regionSigungu].filter(Boolean).join(" ")],
          ]
            .filter(([, value]) => value && value !== "-")
            .map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="shrink-0 font-semibold text-slate-600">{label}</dt>
                <dd className="text-right font-semibold break-keep text-slate-900">{value}</dd>
              </div>
            ))}
        </dl>
        <div className="mt-6 flex flex-col gap-2">
          <DirectOrExternalApply job={job} directApply={directApply} inApp={inApp} className="h-12 w-full rounded-xl bg-atomic-blue-600 text-body-1 font-semibold" />
          <JobBookmarkButton
            jobId={job.id}
            jobCategory={job.jobCategory}
            variant="full"
            isAuthenticated={isAuthenticated}
            initialBookmarked={isBookmarked}
            className="h-12 w-full rounded-xl text-body-2"
          />
        </div>
        {/* 지원은 바깥 사이트에서 해 우리가 알 수 없다. 지원 단추 바로 아래에 두어 다녀온 뒤 표시하기 쉽게 한다. */}
        {!directApply && isAuthenticated && (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="text-body-2 font-semibold text-slate-900">이 공고에 지원하셨나요?</p>
            <p className="mt-0.5 text-body-3 font-medium break-keep text-slate-600">표시해 두면 마이페이지에 기록돼요.</p>
            <div className="mt-3">
              <JobApplicationStatusControl jobId={job.id} status={applicationStatus} layout="block" />
            </div>
          </div>
        )}
      </div>
     </aside>
    </div>
    </div>

    {/* ── 하단 고정 CTA (좁은 화면) ── */}
    {/* ah-detail: 모양 없는 표시. 앱에서만 포인트 알림을 이 줄 위로 올린다(globals.css --ah-toast-bottom). 웹은 그대로 */}
    <div className="ah-detail fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4.5 py-3 lg:px-8">
        <div className="flex w-full max-w-3xl items-center gap-3">
        <DirectOrExternalApply job={job} directApply={directApply} inApp={inApp} className="h-12 flex-1 rounded-xl bg-atomic-blue-600 text-body-1 font-semibold" />
        <JobBookmarkButton
          jobId={job.id}
          jobCategory={job.jobCategory}
          variant="full"
          isAuthenticated={isAuthenticated}
          initialBookmarked={isBookmarked}
          className="h-12 shrink-0 rounded-xl"
        />
        </div>
      </div>
    </div>
    </div>
  );
}

function DirectOrExternalApply({
  job,
  directApply,
  inApp,
  className,
}: {
  job: Job;
  directApply: DirectApplyState | null;
  inApp: boolean;
  className: string;
}) {
  if (!directApply) return <JobApplyButton jobId={job.id} sourceUrl={job.sourceUrl} className={className} />;
  // 버튼(button.tsx)과 같은 호버 · 눌림 · 포커스 모양.
  const btnFx =
    "transition-colors duration-200 ease-in-out outline-none hover:bg-brand-blue-600 active:bg-brand-blue-700 focus-visible:ring-3 focus-visible:ring-ring/50";
  if (directApply.isOwner) {
    return (
      <Link href="/employer" className={cn(className, btnFx, "flex items-center justify-center text-white")}>
        내 공고 관리하기
      </Link>
    );
  }
  if (directApply.hidden) {
    return <span className={cn(className, "flex items-center justify-center bg-slate-100 text-slate-500")}>숨겨진 공고예요(관리자 확인 중)</span>;
  }
  if (directApply.blocked && !(directApply.myStatus && directApply.myStatus !== "cancelled")) {
    return <span className={cn(className, "flex items-center justify-center bg-slate-100 text-slate-500")}>차단한 사장님 공고예요</span>;
  }
  if (directApply.myStatus && directApply.myStatus !== "cancelled") {
    return (
      <div className="flex-1">
        {/* 앱 마이에는 #mypage-applied 자리가 없다 → 앱은 지원한 공고 탭으로(12/8 리뷰). 웹은 그대로 */}
        <Link
          href={inApp ? "/mypage/jobs?tab=applied" : "/mypage#mypage-applied"}
          className={cn(className, "flex items-center justify-center bg-slate-100 text-slate-700")}
        >
          지원 완료 · 현황 보기
        </Link>
        <CancelApplyButton jobId={job.id} />
      </div>
    );
  }
  if (!directApply.canApply) {
    return <span className={cn(className, "flex items-center justify-center bg-slate-100 text-slate-500")}>마감된 공고예요</span>;
  }
  return (
    <Link href={`/jobs/${job.id}/apply`} className={cn(className, btnFx, "flex items-center justify-center text-white")}>
      바로 지원하기
    </Link>
  );
}
