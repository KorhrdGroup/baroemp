import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink as ExternalLinkIcon,
  KeyRound,
  ListChecks,
  MapPin,
  Plus,
  Sparkles,
} from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { Occupation, OccupationRecommendation } from "@/types";
import { cn } from "@/lib/utils";
import {
  isPreferredQualification,
  NO_REQUIRED_QUALIFICATION_RISK,
  qualificationName,
} from "@/lib/qualification";
import { TrackedLink } from "./tracked-link";

const GRADE_STYLE: Record<OccupationRecommendation["grade"], string> = {
  "매우 잘 맞아요": "bg-emerald-50 text-emerald-700",
  "잘 맞아요": "bg-brand-blue-50 text-brand-blue-700",
  "도전해볼 만해요": "bg-amber-50 text-amber-700",
  "준비가 더 필요해요": "bg-slate-100 text-slate-600",
};

/**
 * 적합도 숫자도 등급 배지와 같은 계열로 물들인다.
 * 숫자만 늘 파랑이면 "준비가 더 필요해요"인 직업에서도 점수가 강조되어 신호가 어긋난다.
 */
const GRADE_SCORE_STYLE: Record<OccupationRecommendation["grade"], string> = {
  "매우 잘 맞아요": "text-emerald-700",
  "잘 맞아요": "text-brand-blue-600",
  "도전해볼 만해요": "text-amber-700",
  "준비가 더 필요해요": "text-slate-600",
};

const SUBSCORES: { key: keyof OccupationRecommendation; label: string }[] = [
  { key: "dimensionFitScore", label: "직무 적합도" },
  { key: "conditionFitScore", label: "근무조건 적합도" },
  { key: "experienceUtilizationScore", label: "경력 활용도" },
  { key: "entryFeasibilityScore", label: "진입 가능성" },
];

interface OccupationRecommendationCardProps {
  rank: number;
  rec: OccupationRecommendation;
  occupation?: Occupation;
  sessionId: string;
  userId?: string;
  anonymousId?: string;
  defaultOpen?: boolean;
  regionLabel?: string;
  /** 실제 jobs DB 기준 채용건수 (STEP 4). 아직 계산 전이거나 jobCategoryCode가 없으면 undefined. */
  jobCount?: { total: number; highMatchCount: number };
  /**
   * "준비하면 열리는 직업" 트랙 표시. 총점은 자격 미보유 감점이 섞여 있어 낮게 보이므로,
   * 이 변형에서는 성향(직무 적합도)을 앞세우고 "자격 취득 시 가능" 신호를 함께 보여준다.
   */
  variant?: "ready" | "preparation";
  /** 추천 취득 과정의 외부 신청/안내 페이지. 있으면 "준비하러 가기" 버튼으로 연결한다. */
  prepareUrl?: string;
  /** 외부 페이지가 등록된 취득 과정 목록. 미보유 자격 칩을 과정 페이지로 잇는 데 쓴다. */
  externalCourses?: ExternalCourseLink[];
}

export interface ExternalCourseLink {
  contentId: string;
  title: string;
  url: string;
}

/** 새 창으로 여는 바깥 주소인지. 앱에서는 과정 링크가 사이트 안 주소(/consulting)로 바뀌어 들어온다. */
export function isExternalUrl(url?: string | null): boolean {
  return Boolean(url) && (!url!.startsWith("/") || url!.startsWith("//"));
}

/**
 * 자격 이름으로 취득 과정을 찾는다. 콘텐츠에 자격 연결 필드가 따로 없어서
 * 과정 제목에 자격 이름이 들어 있는지로 잇는다 (예: "사회복지사 2급" ↔ "사회복지사 2급 학점은행 과정").
 */
function findCourseForQualification(courses: ExternalCourseLink[], name: string): ExternalCourseLink | undefined {
  return courses.find((c) => c.title.includes(name) || name.includes(c.title));
}

/**
 * 일자리 찾기에 넘길 검색어. "서비스직(매장관리)"처럼 괄호가 붙은 이름은 그대로 찾으면 공고 제목과 맞지 않아 0건이 된다.
 * 괄호 안의 구체적인 일 이름(매장관리)으로 찾는다.
 */
export function jobSearchKeyword(occupationName: string): string {
  return occupationName.match(/\(([^)]+)\)/)?.[1]?.trim() || occupationName;
}

export function OccupationRecommendationCard({
  rank,
  rec,
  occupation,
  sessionId,
  userId,
  anonymousId,
  defaultOpen,
  regionLabel,
  jobCount,
  variant = "ready",
  prepareUrl,
  externalCourses = [],
}: OccupationRecommendationCardProps) {
  const postingCount = jobCount?.total ?? 0;
  const isPreparation = variant === "preparation";

  /*
   * 이미 저장된 진단 결과에는 우대 자격만 없어도 "자격 없음"이 걸림돌로 들어가 있다.
   * (매처는 고쳤지만 지난 결과는 그대로다.) 읽는 시점에 필수가 실제로 빈 경우만 남긴다.
   */
  const missesRequiredQualification = rec.requiredQualifications.some(
    (q) => !isPreferredQualification(q) && rec.missingConditions.includes(q),
  );
  const risks = missesRequiredQualification
    ? rec.risks
    : rec.risks.filter((risk) => risk !== NO_REQUIRED_QUALIFICATION_RISK);

  const missingRequiredNames = rec.requiredQualifications
    .filter((q) => !isPreferredQualification(q) && rec.missingConditions.includes(q))
    .map(qualificationName);
  const recommendedCourse = rec.readinessProjection?.[0];

  // "상담받기"가 데려갈 과정: 없는 필수 자격과 이름이 맞는 과정을 먼저, 없으면 추천 취득 과정을 쓴다.
  const consultCourse =
    missingRequiredNames.map((name) => findCourseForQualification(externalCourses, name)).find(Boolean) ??
    (prepareUrl && recommendedCourse
      ? { contentId: recommendedCourse.contentId, title: recommendedCourse.contentTitle, url: prepareUrl }
      : undefined);

  return (
    <details
      open={defaultOpen}
      className={cn(
        // 회색 띠 위의 흰 카드(/draft3). 테두리 없이 바탕색으로 가른다. 순위는 왼쪽 번호 배지가 짚어준다.
        "smooth-details group rounded-card bg-white",
      )}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-card px-5 py-5 sm:px-7 sm:py-6">
        <div className="flex items-center gap-4">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-full text-body-2 font-semibold",
              // 준비 트랙은 순위 경쟁이 아니라 "열리는 가능성" 목록이므로 1위 강조를 하지 않는다.
              !isPreparation && rank === 1 ? "bg-atomic-blue-600 text-white" : "bg-slate-100 text-slate-600",
            )}
          >
            {isPreparation ? <KeyRound className="size-4.5" /> : rank}
          </span>
          <div>
            <p className="text-body-1 font-semibold text-slate-900 sm:text-title-3 sm:font-bold">{rec.occupationName}</p>
            <p className="mt-1 text-body-3 font-medium text-slate-600">{occupation?.category ?? "추천 직업"}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "hidden rounded-full px-3 py-1 text-body-3 font-semibold sm:inline-flex",
              isPreparation ? "bg-amber-50 text-amber-700" : GRADE_STYLE[rec.grade],
            )}
          >
            {isPreparation ? "자격 취득 시 가능" : rec.grade}
          </span>
          {/*
            준비 트랙의 총점에는 자격 미보유 감점이 섞여 있어, 여기서는 성향 적합도를 보인다.
            다만 위 "지금 바로 지원" 카드의 적합도보다 숫자가 큰 일이 잦아 순서가 뒤바뀐 듯 읽히므로, 작고 무채색으로 눌러 둔다.
          */}
          <div className="text-right">
            <p className={cn(isPreparation ? "text-title-3 font-bold text-slate-700" : cn("text-title-2 font-extrabold", GRADE_SCORE_STYLE[rec.grade]))}>
              {isPreparation ? rec.dimensionFitScore : rec.totalScore}
            </p>
            <p className="text-caption-1 font-medium whitespace-nowrap text-slate-600">{isPreparation ? "성향 적합도" : "적합도"}</p>
          </div>
          <ChevronDown className="size-5 shrink-0 text-slate-500 transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none" />
        </div>
      </summary>

      <div className="border-t border-border px-5 py-6 sm:px-7">
        <span
          className={cn(
            "inline-flex rounded-full px-3 py-1 text-body-3 font-semibold sm:hidden",
            isPreparation ? "bg-amber-50 text-amber-700" : GRADE_STYLE[rec.grade],
          )}
        >
          {isPreparation ? "자격 취득 시 가능" : rec.grade}
        </span>

        {occupation?.description && (
          <p className="mt-3 text-body-2-reading font-medium text-slate-600">{occupation.description}</p>
        )}

        {/* 준비 트랙: 무엇을 채우면 열리는지 짚고, 갈 곳이 있으면 상담으로 보낸다. */}
        {isPreparation && missingRequiredNames.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50/70 p-4">
            <p className="flex items-center gap-1.5 text-body-3 font-semibold text-amber-800">
              <KeyRound className="size-4" /> {missingRequiredNames.join(", ")} 취득 시 지원할 수 있어요
            </p>
            {consultCourse ? (
              <TrackedLink
                sessionId={sessionId}
                kind="content"
                targetId={consultCourse.contentId}
                userId={userId}
                anonymousId={anonymousId}
                href={consultCourse.url}
                target={isExternalUrl(consultCourse.url) ? "_blank" : undefined}
                rel={isExternalUrl(consultCourse.url) ? "noopener noreferrer" : undefined}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-body-3 font-semibold text-slate-800"
              >
                상담받기
                {isExternalUrl(consultCourse.url) && <ExternalLinkIcon className="size-3.5 text-slate-500" />}
              </TrackedLink>
            ) : (
              recommendedCourse && (
                <p className="w-full text-body-3 font-medium text-amber-700">
                  추천 취득 과정: {recommendedCourse.contentTitle} — 아래 &quot;도움이 되는 자격 취득 과정&quot;에서
                  확인해보세요.
                </p>
              )
            )}
          </div>
        )}

        {/* 세부 적합도 */}
        {/* 네 지표를 각각 회색 상자에 담는다. 배경 없이 나열하면 어디까지가 한 지표인지 흐리다. */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SUBSCORES.map(({ key, label }) => (
            <div key={label} className="rounded-xl bg-slate-50 p-4">
              <p className="text-caption-1 font-medium text-slate-600">{label}</p>
              <p className="mt-1 text-title-3 font-bold text-slate-900">{rec[key] as number}</p>
              <Progress value={rec[key] as number} className="mt-2 h-1.5" />
            </div>
          ))}
        </div>

        {/*
          지원금 상세의 "내 조건과 비교"와 같은 방식.
          맞는 이유(파랑)와 걸리는 점(주황)을 색 있는 면으로 갈라 한눈에 구분되게 한다.
        */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-brand-blue-50/60 p-4">
            <p className="flex items-center gap-1.5 text-body-3 font-semibold text-brand-blue-700">
              <Sparkles className="size-4" /> 왜 추천되었나요
            </p>
            <ul className="mt-2 space-y-1 text-body-3 font-medium text-slate-600">
              {rec.reasons.map((reason) => (
                <li key={reason}>· {reason}</li>
              ))}
            </ul>
          </div>
          {risks.length > 0 ? (
            <div className="rounded-xl bg-orange-50/60 p-4">
              <p className="flex items-center gap-1.5 text-body-3 font-semibold text-orange-600">
                <AlertTriangle className="size-4" /> 고려할 점
              </p>
              <ul className="mt-2 space-y-1 text-body-3 font-medium text-slate-600">
                {risks.map((risk) => (
                  <li key={risk}>· {risk}</li>
                ))}
              </ul>
            </div>
          ) : (
            /* 비워두면 "안 뜬 건가?" 싶다. 걸리는 게 없다는 것도 알려줄 값이다. */
            <div className="rounded-xl bg-emerald-50/60 p-4">
              <p className="flex items-center gap-1.5 text-body-3 font-semibold text-emerald-700">
                <CheckCircle2 className="size-4" /> 고려할 점
              </p>
              <p className="mt-2 text-body-3 font-medium text-slate-600">지금 조건에서 걸리는 점이 없어요.</p>
            </div>
          )}
        </div>

        {/*
          자격 요건.
          이전에는 "필요한 자격 · 부족한 조건" 한 줄에 요건과 미충족을 섞어 넣어서,
          이미 보유한 자격도 부족한 것처럼 읽혔다. 보유/필요를 갈라 표시한다.

          없는 자격이라도 우대는 필수와 무게가 다르다.
          둘 다 주황 "필요"로 칠하면 자격 없이도 지원 가능한 직업이 막힌 것처럼 보인다.
          우대는 파랑으로 둔다. 회색은 배경인 slate-50에 묻혀 없는 칩처럼 읽혔고,
          막는 조건(주황)이 아니라 갖추면 유리한 것이라는 신호를 따로 줘야 한다.
        */}
        {rec.requiredQualifications.length > 0 && (
          <div className="mt-3 rounded-xl bg-slate-50 p-4">
            <p className="flex items-center gap-1.5 text-body-3 font-semibold text-slate-700">
              <ListChecks className="size-4 text-slate-500" /> 자격 요건
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {rec.requiredQualifications.map((q) => {
                const missing = rec.missingConditions.includes(q);
                const preferred = isPreferredQualification(q);
                return (
                  <span
                    key={q}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-3 py-1 text-body-3 font-medium",
                      !missing
                        ? "bg-emerald-50 text-emerald-700"
                        : preferred
                          ? "bg-brand-blue-50 text-brand-blue-700"
                          : "bg-orange-50 text-orange-700",
                    )}
                  >
                    {!missing ? (
                      <CheckCircle2 className="size-3.5" />
                    ) : preferred ? (
                      <Plus className="size-3.5" />
                    ) : (
                      <AlertTriangle className="size-3.5" />
                    )}
                    {qualificationName(q)}
                    <span className="text-caption-1 opacity-80">
                      {!missing ? "보유" : preferred ? "우대" : "필수"}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* 관련 채용공고 */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-4">
          <div className="text-body-3 font-medium text-slate-600">
            <p className="flex items-center gap-1.5">
              <MapPin className="size-4 text-slate-500" />
              {postingCount > 0 ? (
                <>
                  {regionLabel ? `${regionLabel} 지역 ` : ""}현재 관련 채용공고 <strong className="text-slate-800">{postingCount}건</strong>
                </>
              ) : (
                `${regionLabel ? `${regionLabel} 지역에는 ` : ""}지금 올라온 관련 공고가 없어요`
              )}
            </p>
            {jobCount && jobCount.highMatchCount > 0 && (
              <p className="mt-1 text-body-3 font-medium text-brand-blue-600">
                내 조건과 높은 일치 <strong>{jobCount.highMatchCount}건</strong>
              </p>
            )}
          </div>
          <TrackedLink
            sessionId={sessionId}
            kind="occupation"
            targetId={rec.occupationId}
            userId={userId}
            anonymousId={anonymousId}
            /*
             * 직종 코드가 아니라 직업 이름으로 검색해 넘긴다.
             * 코드로 넘기면 검색창이 빈 채로 드롭다운만 바뀌어 무엇으로 좁혀졌는지 알기 어렵고,
             * 사용자가 검색어를 고쳐 넓히거나 좁힐 수도 없다.
             * 이름 검색은 제목·본문까지 훑어 코드가 다른 관련 공고도 함께 걸린다.
             */
            /* 일자리 찾기는 지역을 안 주면 내 희망 지역으로 좁힌다. 내 지역에 공고가 없을 때는 전국(region=all)으로 넘긴다. */
            href={`/jobs?keyword=${encodeURIComponent(jobSearchKeyword(rec.occupationName))}${postingCount > 0 ? "" : "&region=all"}`}
            /* 공고가 없을 때는 이름 검색으로 다른 지역 공고까지 보게 하되, 주된 행동처럼 파랗게 두지 않는다. */
            className={cn(
              "inline-flex h-12 items-center rounded-xl px-5 text-body-3 font-semibold",
              postingCount > 0 ? "bg-atomic-blue-600 text-white" : "border border-slate-300 bg-white text-slate-800",
            )}
          >
            {postingCount > 0 ? "채용공고 보기" : "다른 지역 공고 보기"}
          </TrackedLink>
        </div>

        {/*
          이력서 준비 연결 (스펙 34번: 강제하지 않는 선택적 CTA).
          홈의 "바로가기"와 같은 테두리 버튼을 쓴다. 파란 밑줄 링크로 두면
          바로 위 "채용공고 보기"와 무게가 비슷해져 무엇이 주된 행동인지 흐려진다.
        */}
        <div className="mt-3 flex flex-wrap justify-end gap-4">
          <Link
            href={`/resume/new?occupation=${rec.occupationId}&title=${encodeURIComponent(rec.occupationName)}`}
            className="flex h-12 items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 text-body-3 font-semibold text-slate-800"
          >
            {rec.occupationName} 취업용 이력서 준비하기
            <ChevronRight className="size-4" />
          </Link>
        </div>
      </div>
    </details>
  );
}
