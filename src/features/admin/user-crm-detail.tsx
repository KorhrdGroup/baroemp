import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Region, UserCrmDetail } from "@/types";
import {
  labelAgeGroup,
  labelDesiredStartTiming,
  labelLeadStatus,
  labelRegion,
} from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  CONSULTATION_CHANNEL_LABELS,
  CONSULTATION_STATUS_LABELS,
  isConsultationStatus,
} from "@/lib/consultation/constants";
import { RecalculateLeadButton } from "./recalculate-lead-button";
import { TestAccountToggle } from "./test-account-toggle";
import { formatPhone } from "@/lib/utils/phone";
import { UserActivityTimeline } from "./user-activity-timeline";
import { kstDate, kstDateTime } from "@/lib/utils/kst-time";
import { crmEligibleJobText } from "@/lib/career-gap/eligible-sample-text";
import { channelLabel } from "@/lib/stats/labels";
import { labelActivityEvent } from "@/lib/activity/event-labels";
import { MemberNotes } from "./member-notes";
import type { MemberAssessmentAnswers, MemberNote } from "@/services/member-extras.service";

/** 영업 리드와 같은 규칙으로 매긴 이 회원의 영업 등급 · 권할 상품(이사님 요청 9 · 13번). */
export interface MemberSalesSummary {
  priority: 1 | 2 | 3;
  salesAngle?: string;
  reasons: string[];
  actions: string[];
  ageLabel?: string;
  regionLabel?: string;
  employmentLabel?: string;
  topOccupationName?: string;
  topOccupationScore?: number;
  heldQualifications: string[];
  /** 등록 상품이 안 맞을 때 참고로 보이는 "1순위 직업에 필요한데 없는 자격" */
  proposedCourse?: string;
  product?: { name: string; reason: string; cautions: string[] };
  productNote?: string;
  jobOnly?: boolean;
}

const PRIORITY_LOOK: Record<1 | 2 | 3, { label: string; cls: string }> = {
  1: { label: "1순위", cls: "bg-[#FDECEC] text-[#D93036]" },
  2: { label: "2순위", cls: "bg-[#FFF1E3] text-[#C2560C]" },
  3: { label: "일반", cls: "bg-slate-100 text-slate-500" },
};

// 상담관리 화면과 같은 이름(신청 표의 원래 상태)을 쓴다. 원래 상태가 없는 예전(mock) 데이터만 아래 이름으로.
const CONSULTATION_FALLBACK_LABELS: Record<string, string> = {
  requested: "새 신청",
  scheduled: "일정 잡음",
  completed: "상담 완료",
  cancelled: "취소",
  no_show: "불참",
};

function consultationStatusLabel(c: { status: string; requestStatus?: string }): string {
  if (c.requestStatus && isConsultationStatus(c.requestStatus)) return CONSULTATION_STATUS_LABELS[c.requestStatus];
  return CONSULTATION_FALLBACK_LABELS[c.status] ?? c.status;
}

function gradeClass(grade: string): string {
  if (grade === "A") return "bg-red-50 text-red-600";
  if (grade === "B") return "bg-amber-50 text-amber-700";
  if (grade === "C") return "bg-brand-blue-50 text-brand-blue-600";
  return "bg-slate-100 text-slate-500";
}

function SectionCard({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <Card className="rounded-xl border-0 bg-white py-0 shadow-none ring-1 ring-slate-200">
      <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-4 py-3">
        <CardTitle className="text-label-1">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="px-4 py-4">{children}</CardContent>
    </Card>
  );
}

const PLATFORM_LABEL: Record<string, string> = { ios: "아이폰", android: "안드로이드", web: "웹" };

/** 연락 동의를 종류별로 나눠 보여 준다(이사님 요청 18번). */
function ConsentBadge({
  label,
  on,
  title,
  onText = "동의",
  offText = "안 함",
}: {
  label: string;
  on: boolean;
  title?: string;
  onText?: string;
  offText?: string;
}) {
  return (
    <Badge
      title={title}
      variant={on ? "default" : "outline"}
      className={cn(
        "rounded-md text-label-2",
        on ? "border-0 bg-brand-blue-50 text-brand-blue-700" : "text-slate-400",
      )}
    >
      {label} {on ? onText : offText}
    </Badge>
  );
}

/** 회원 상세 맨 위 세 줄 요약 + 권할 상품 한 줄(이사님 요청 13번). */
function SummaryBox({ sales, error, isStaffOrTest }: { sales: MemberSalesSummary | null; error?: string; isStaffOrTest: boolean }) {
  if (error) return <p className="rounded-lg bg-rose-50 px-3 py-2 text-label-1 text-rose-700">{error}</p>;
  if (!sales) {
    return (
      <p className="rounded-xl bg-slate-50 px-4 py-3 text-label-1 text-slate-500">
        {isStaffOrTest ? "직원 · 테스트 계정은 영업 대상에서 빠져 요약이 없습니다." : "영업 요약을 만들 자료가 없습니다."}
      </p>
    );
  }
  const who = [sales.ageLabel, sales.regionLabel, sales.employmentLabel].filter(Boolean).join(" · ") || "연령 · 지역 · 취업상태 답 없음";
  const held = sales.heldQualifications.length ? `보유 자격 ${sales.heldQualifications.join(", ")}` : "보유 자격 없음";
  const want = sales.topOccupationName
    ? `직업진단 1순위 ${sales.topOccupationName}${sales.topOccupationScore != null ? ` (${sales.topOccupationScore}점)` : ""}`
    : "직업진단 전";
  const recent = sales.actions.length ? `최근 행동 ${sales.actions.slice(0, 3).join(", ")}` : "최근 90일 행동 없음";
  const look = PRIORITY_LOOK[sales.priority];
  return (
    <div className="space-y-2 rounded-xl bg-white px-4 py-3 text-label-1 ring-1 ring-slate-200">
      <p className="text-slate-700">
        <b className="mr-2 font-semibold text-slate-400">누구</b>
        {who} · {held}
      </p>
      <p className="text-slate-700">
        <b className="mr-2 font-semibold text-slate-400">원함</b>
        {want} · {recent}
      </p>
      <p className="flex flex-wrap items-center gap-2 text-slate-700">
        <b className="font-semibold text-slate-400">영업</b>
        <Badge className={cn("rounded-md border-0 font-bold", look.cls)}>{look.label}</Badge>
        <span>{sales.reasons.join(", ") || "근거 없음"}</span>
      </p>
      <p className="border-t border-slate-100 pt-2 text-slate-800">
        <b className="mr-2 font-semibold text-brand-blue-600">권할 상품</b>
        {sales.product ? (
          <>
            <span className="font-semibold">{sales.product.name}</span> · {sales.product.reason}
            {sales.product.cautions.length > 0 && <span className="ml-1 text-[#C2560C]">({sales.product.cautions.join(", ")})</span>}
          </>
        ) : (
          <span className="text-slate-500">
            {sales.productNote ? <b className="font-semibold text-[#C2560C]">{sales.productNote} · </b> : null}
            맞는 등록 상품 없음{sales.proposedCourse && !sales.jobOnly ? ` — 참고: 1순위 직업에 필요한 자격 ${sales.proposedCourse} (등록 상품 아님)` : ""}
          </span>
        )}
      </p>
    </div>
  );
}

/** 회원이 직업진단에서 고른 답(이사님 요청 14번). 묶음(기본 정보 · 경력 …)마다 질문 → 답. */
function AssessmentAnswersList({ data, error }: { data?: MemberAssessmentAnswers; error?: string }) {
  if (error) return <p className="rounded-lg bg-rose-50 px-3 py-2 text-label-1 text-rose-700">{error}</p>;
  if (!data || data.lines.length === 0)
    return (
      <p className="text-label-1 text-slate-500">
        {data?.completedAt ? `직업진단을 끝냈지만(${kstDateTime(data.completedAt)}) 보여 줄 답이 없습니다.` : "끝낸 직업진단이 없습니다."}
      </p>
    );
  const groups = new Map<string, MemberAssessmentAnswers["lines"]>();
  for (const l of data.lines) groups.set(l.sectionLabel, [...(groups.get(l.sectionLabel) ?? []), l]);
  return (
    <div className="space-y-4">
      {data.completedAt && <p className="text-label-2 text-slate-400">최근 진단 {kstDateTime(data.completedAt)} · 다시 한 진단에서 건너뛴 문항은 앞선 답을 보여 줍니다</p>}
      {[...groups].map(([section, lines]) => (
        <div key={section}>
          <p className="mb-1.5 text-label-2 font-semibold text-slate-500">{section}</p>
          <dl className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-100">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-1 gap-1 px-3 py-2 text-label-1 sm:grid-cols-[1fr_1fr] sm:gap-4">
                <dt className="text-slate-500">{l.question}</dt>
                <dd className="font-semibold text-slate-800">{l.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

export function UserCrmDetailView({
  detail,
  sales,
  answers,
  notes,
}: {
  detail: UserCrmDetail;
  sales: { data: MemberSalesSummary | null; error?: string };
  answers: { data?: MemberAssessmentAnswers; error?: string };
  notes: { list: MemberNote[]; error?: string };
}) {
  const { profile, careerProfile, lead, acquisition } = detail;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/users" className="text-label-2 text-brand-blue-600 hover:underline">
            ← 회원 목록
          </Link>
          <h1 className="mt-1 text-title-3 font-bold text-slate-900">{profile.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-label-1 text-slate-500">
            <span>
              회원 상세 · {profile.email} · {formatPhone(profile.phone) || "-"}
            </span>
            {profile.role !== "USER" ? (
              <Badge className="rounded-md border-0 bg-slate-800 text-label-2 text-white" title="직원 · 관리자 계정은 통계 · 영업 숫자에서 빠집니다">
                직원
              </Badge>
            ) : profile.isTestAccount ? (
              <Badge className="rounded-md border-0 bg-amber-100 text-label-2 text-amber-800" title="통계 · 영업 리드 · 업셀링 숫자에서 빠집니다">
                테스트 계정
              </Badge>
            ) : null}
          </p>
          {/* 연락 동의는 종류별로(이사님 요청 18번). 상담 가능성 등급과는 별개 — 동의한 수단으로만 연락한다. */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <ConsentBadge
              label="문자 · 전화(마케팅 수신)"
              on={detail.consents.marketing}
              title={
                detail.consents.marketingAt
                  ? `동의일 ${kstDate(detail.consents.marketingAt)} · 문자와 전화는 가입할 때 한 번에 받습니다`
                  : "문자와 전화는 가입할 때 '마케팅 수신 동의' 하나로 받습니다"
              }
            />
            <ConsentBadge
              label="공고 알림 문자"
              on={detail.consents.jobAlert}
              title={detail.consents.jobAlertAt ? `신청일 ${kstDate(detail.consents.jobAlertAt)}` : "맞춤 공고 알림 신청"}
            />
            {/* 앱 알림 허용은 광고성 푸시 동의가 아니다 → "동의"라고 쓰지 않는다. 광고 푸시는 마케팅 수신 동의 기준. */}
            <ConsentBadge
              label={
                detail.consents.push
                  ? `앱 알림(${detail.consents.pushPlatforms.map((p) => PLATFORM_LABEL[p] ?? p).join(" · ")})`
                  : "앱 알림"
              }
              on={detail.consents.push}
              onText="허용 기기 있음"
              offText="허용 기기 없음"
              title="최근 60일 안에 연 앱 기기 중 알림을 허용한 기기가 있는지. 광고성 푸시는 '마케팅 수신' 동의를 따릅니다"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {profile.role === "USER" && <TestAccountToggle userId={profile.id} isTest={Boolean(profile.isTestAccount)} />}
        </div>
      </div>

      <SummaryBox sales={sales.data} error={sales.error} isStaffOrTest={profile.role !== "USER" || Boolean(profile.isTestAccount)} />

      <SectionCard title="관리자 메모">
        <MemberNotes userId={profile.id} notes={notes.list} loadError={notes.error} />
      </SectionCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="기본 정보">
          <dl className="grid grid-cols-2 gap-3 text-label-1">
            <div>
              <dt className="text-slate-400">이름</dt>
              <dd className="font-semibold">{profile.name}</dd>
            </div>
            <div>
              <dt className="text-slate-400">연령대</dt>
              <dd className="font-semibold">{labelAgeGroup(careerProfile?.ageGroup)}</dd>
            </div>
            <div>
              <dt className="text-slate-400">지역</dt>
              <dd className="font-semibold">
                {labelRegion(careerProfile?.region) || profile.regionSido}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">연락처</dt>
              <dd className="font-semibold">{formatPhone(profile.phone) || "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-400">가입일</dt>
              <dd className="font-semibold">{kstDate(profile.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-slate-400">최근활동</dt>
              <dd className="font-semibold">{profile.lastActiveAt ? kstDateTime(profile.lastActiveAt) : "-"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-400">유입</dt>
              <dd className="font-semibold">
                {acquisition?.utmSource
                  ? [channelLabel(acquisition.utmSource), acquisition.utmCampaign].filter(Boolean).join(" / ")
                  : "기록 없음"}
                {acquisition?.selfSource && (
                  <span className="font-medium text-slate-500"> · 회원 답: {channelLabel(acquisition.selfSource)}</span>
                )}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard title="영업 등급 (영업 리드와 같은 기준)">
          <div className="space-y-3 text-label-1">
            {sales.data ? (
              <>
                <div className="flex items-center gap-2">
                  <Badge className={cn("rounded-md border-0 px-2 font-bold", PRIORITY_LOOK[sales.data.priority].cls)}>
                    {PRIORITY_LOOK[sales.data.priority].label}
                  </Badge>
                  {sales.data.salesAngle && <span className="text-slate-700">{sales.data.salesAngle}</span>}
                </div>
                <div className="space-y-1 rounded-lg bg-slate-50 p-3">
                  <p className="text-label-2 font-semibold text-slate-500">등급 근거</p>
                  {sales.data.reasons.length === 0 && <p className="text-slate-500">근거 없음</p>}
                  {sales.data.reasons.map((r) => (
                    <p key={r}>· {r}</p>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-slate-500">{sales.error ? "영업 등급을 불러오지 못했습니다." : "영업 대상이 아닙니다."}</p>
            )}
            {lead && (
              <details className="text-label-2 text-slate-500">
                <summary className="cursor-pointer">참고: 예전 활동 점수 {lead.score.totalScore}점 ({lead.score.grade}) · {labelLeadStatus(lead.status)}</summary>
                <div className="mt-2 space-y-1">
                  <p>최근행동: {labelActivityEvent(lead.recentActionLabel)}</p>
                  {lead.score.signals
                    .filter((sig) => sig.active)
                    .map((sig) => (
                      <div key={sig.key} className="flex justify-between">
                        <span>{sig.label}</span>
                        <span>+{sig.points}</span>
                      </div>
                    ))}
                  <div className="pt-1">
                    <RecalculateLeadButton userId={profile.id} />
                  </div>
                </div>
              </details>
            )}
          </div>
        </SectionCard>

        <SectionCard title="취업 정보">
          {careerProfile ? (
            <dl className="grid grid-cols-2 gap-3 text-label-1">
              <div>
                <dt className="text-slate-400">취업상태</dt>
                <dd className="font-semibold">{careerProfile.employmentStatus}</dd>
              </div>
              <div>
                <dt className="text-slate-400">희망직업</dt>
                <dd className="font-semibold">
                  {careerProfile.desiredJobCategories?.join(", ") || "-"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">희망급여</dt>
                <dd className="font-semibold">
                  {careerProfile.desiredSalaryMin}~{careerProfile.desiredSalaryMax}만원
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">희망취업시기</dt>
                <dd className="font-semibold">
                  {labelDesiredStartTiming(careerProfile.desiredStartTiming)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-400">취업장벽</dt>
                <dd className="font-semibold">
                  {careerProfile.employmentBarriers?.join(", ") || "-"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-label-1 text-slate-500">취업 정보 없음</p>
          )}
        </SectionCard>

        <SectionCard title="관심">
          <div className="space-y-3 text-label-1">
            <div>
              <p className="mb-1 text-label-2 text-slate-400">관심직업</p>
              <div className="flex flex-wrap gap-1">
                {detail.interestedJobs.map((item) => (
                  <Badge key={item.id} variant="outline" className="rounded-md">
                    {item.label}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-label-2 text-slate-400">보유자격</p>
              <div className="flex flex-wrap gap-1">
                {detail.heldQualifications.length ? (
                  detail.heldQualifications.map((item) => (
                    <Badge key={item.id} variant="secondary" className="rounded-md">
                      {item.label}
                    </Badge>
                  ))
                ) : (
                  <span className="text-slate-500">없음</span>
                )}
              </div>
            </div>
            <div>
              <p className="mb-1 text-label-2 text-slate-400">관심자격</p>
              <div className="flex flex-wrap gap-1">
                {detail.interestedQualifications.map((item) => (
                  <Badge key={item.id} className="rounded-md bg-brand-blue-50 text-brand-blue-600">
                    {item.label}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-label-2 text-slate-400">관심콘텐츠</p>
              <ul className="space-y-1">
                {detail.interestedContents.map((item) => (
                  <li key={item.id} className="flex justify-between">
                    <span>{item.label}</span>
                    <span className="font-semibold">{item.score}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="채용 관심 (공고를 어떻게 봤나)">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">최근 7일 공고조회</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.jobBehavior.recentViewCount}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">찜</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.jobBehavior.bookmarkCount}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">지원클릭</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.jobBehavior.applyClickCount}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-label-2 font-semibold text-slate-500">많이 본 직업 (실제 조회 · 찜 · 지원 기준)</p>
            {detail.jobBehavior.topInterestOccupations.length === 0 ? (
              <p className="text-label-1 text-slate-400">아직 데이터가 없습니다.</p>
            ) : (
              <ul className="space-y-1 text-label-1">
                {detail.jobBehavior.topInterestOccupations.map((item) => (
                  <li key={item.label} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="font-bold text-brand-blue-600">{item.count}점</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-label-2 font-semibold text-slate-500">많이 본 세부 관심</p>
            <div className="flex flex-wrap gap-1.5">
              {detail.jobBehavior.topDetailTags.length === 0 ? (
                <span className="text-label-1 text-slate-400">아직 데이터가 없습니다.</span>
              ) : (
                detail.jobBehavior.topDetailTags.map((item) => (
                  <Badge key={item.label} variant="outline" className="rounded-md">
                    #{item.label}관심 {item.count}
                  </Badge>
                ))
              )}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-label-2 font-semibold text-slate-500">검색 키워드</p>
            <div className="flex flex-wrap gap-1.5">
              {detail.jobBehavior.searchKeywords.length === 0 ? (
                <span className="text-label-1 text-slate-400">없음</span>
              ) : (
                detail.jobBehavior.searchKeywords.map((kw) => (
                  <Badge key={kw} className="rounded-md bg-brand-blue-50 text-brand-blue-600">
                    {kw}
                  </Badge>
                ))
              )}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-label-2 font-semibold text-slate-500">지역 선호</p>
            <div className="flex flex-wrap gap-1.5">
              {detail.jobBehavior.topRegions.length === 0 ? (
                <span className="text-label-1 text-slate-400">없음</span>
              ) : (
                detail.jobBehavior.topRegions.map((item) => (
                  <Badge key={item.label} variant="secondary" className="rounded-md">
                    {labelRegion(item.label as Region) || item.label} {item.count}
                  </Badge>
                ))
              )}
            </div>
          </div>
        </div>

        {detail.jobBehavior.topInterestOccupations[0] && detail.interestedJobs[0] && (
          <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-label-2 text-rose-700">
            진단에서 고른 직업 1위 &ldquo;{detail.interestedJobs[0].label}&rdquo; vs 실제로 많이 본 직업 1위 &ldquo;
            {detail.jobBehavior.topInterestOccupations[0].label}&rdquo;
            {detail.interestedJobs[0].label === detail.jobBehavior.topInterestOccupations[0].label
              ? " · 일치"
              : " · 불일치"}
          </p>
        )}
      </SectionCard>

      <SectionCard title="지원금 관심 (지원제도를 어떻게 봤나)">
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">지원금 검사</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">
              {detail.supportBehavior.hasCompletedAssessment ? "완료" : "미완료"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">높은 가능성 제도</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.supportBehavior.highEligibilityCount}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">최근 조회</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.supportBehavior.recentViewCount}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-center">
            <p className="text-label-2 text-slate-400">찜</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.supportBehavior.bookmarkCount}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-label-2 font-semibold text-slate-500">많이 본 지원 유형</p>
            {detail.supportBehavior.topCategories.length === 0 ? (
              <p className="text-label-1 text-slate-400">아직 데이터가 없습니다.</p>
            ) : (
              <ul className="space-y-1 text-label-1">
                {detail.supportBehavior.topCategories.map((item) => (
                  <li key={item.label} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="font-bold text-brand-blue-600">{item.count}회</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-label-2 font-semibold text-slate-500">많이 본 지원제도</p>
            {detail.supportBehavior.topPrograms.length === 0 ? (
              <p className="text-label-1 text-slate-400">아직 데이터가 없습니다.</p>
            ) : (
              <ul className="space-y-1 text-label-1">
                {detail.supportBehavior.topPrograms.map((item) => (
                  <li key={item.label} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                    <span className="truncate font-medium text-slate-700">{item.label}</span>
                    <span className="shrink-0 font-bold text-brand-blue-600">{item.count}회</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-label-2">
          <span className="text-slate-400">신청클릭 · {detail.supportBehavior.applyClickCount}회</span>
          {detail.supportBehavior.lastAssessmentCompletedAt && (
            <span className="text-slate-400">
              최근 검사 · {kstDate(detail.supportBehavior.lastAssessmentCompletedAt)}
            </span>
          )}
          {detail.supportBehavior.trainingInterest && (
            <Badge variant="outline" className="rounded-md">
              #교육지원관심
            </Badge>
          )}
          {detail.supportBehavior.regionalInterest && (
            <Badge variant="outline" className="rounded-md">
              #지역지원관심
            </Badge>
          )}
        </div>
      </SectionCard>

      {detail.assessmentResults.length > 0 && (
        <SectionCard title="검사 결과 (내게 맞는 직업 찾기)">
          <div className="space-y-5">
            {detail.assessmentResults.slice(0, 3).map((result, idx) => (
              <div key={result.id} className={cn("rounded-xl p-4", idx === 0 ? "bg-brand-blue-50/60" : "bg-slate-50")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-label-1 font-semibold text-slate-500">
                    {idx === 0 ? "최근 검사" : "이전 검사"} · {kstDateTime(result.completedAt)}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {result.generatedTags.slice(0, 6).map((tag) => (
                      <Badge key={tag} variant="outline" className="rounded-md text-label-2">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
                  {result.recommendations.slice(0, 5).map((rec, i) => (
                    <div key={rec.occupationId} className="rounded-lg bg-white p-3 ring-1 ring-slate-100">
                      <p className="text-label-2 text-slate-400">{i + 1}위</p>
                      <p className="text-label-1 font-semibold text-slate-800">{rec.occupationName}</p>
                      <p className="mt-1 text-label-1 font-bold text-brand-blue-600">{rec.totalScore}점</p>
                      <p className="text-label-2 text-slate-400">준비도 {rec.readinessScore}점</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {detail.assessmentResults.length > 3 && (
              <p className="text-label-2 text-slate-400">외 {detail.assessmentResults.length - 3}건의 검사 이력이 더 있습니다.</p>
            )}
          </div>
        </SectionCard>
      )}

      <SectionCard title="직업진단 답 (회원이 고른 답)">
        <AssessmentAnswersList data={answers.data} error={answers.error} />
      </SectionCard>

      {/* 길어서 접어 둔다(이사님 요청 13번). 누르면 펼친다. */}
      <SectionCard title="활동 기록 (무엇을 보고 · 무엇을 눌렀나)">
        <details>
          <summary className="cursor-pointer text-label-1 font-semibold text-brand-blue-600">
            펼쳐 보기 · 주요 행동 {detail.activityLog.length}건 · 화면 기록 {detail.uiEvents.length}건
          </summary>
          <div className="mt-3">
            <UserActivityTimeline actions={detail.activityLog} uiEvents={detail.uiEvents} />
          </div>
        </details>
      </SectionCard>

      <div className="grid gap-4 xl:grid-cols-3">
        {(
          [
            ["추천 교육 · 콘텐츠", detail.recommendedContents],
            ["추천 직업/채용", detail.recommendedJobs],
            ["추천 지원금", detail.recommendedSupports],
          ] as const
        ).map(([title, items]) => (
          <SectionCard key={title} title={title}>
            <div className="space-y-2 text-label-1">
              {items.length === 0 && <p className="text-slate-500">추천 결과 없음</p>}
              {items.map((item) => (
                <div key={item.id} className="rounded-lg bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{item.title}</p>
                    <Badge className={cn("border-0", gradeClass(item.grade))}>{item.grade}</Badge>
                  </div>
                  <p className="mt-1 text-brand-blue-600">맞춤 점수 {item.score}점</p>
                  <ul className="mt-1 text-label-2 text-slate-500">
                    {/* 더한 근거는 위 3개만, 감점("특정 대상 전용 −40" · "이미 보유한 자격 −50")은 늘 보인다 — 점수가 왜 낮은지 보이게. */}
                    {[...item.reasons.filter((r) => r.score >= 0).slice(0, 3), ...item.reasons.filter((r) => r.score < 0)].map((r) => (
                      <li key={r.ruleKey + r.label} className={r.score < 0 ? "text-rose-600" : undefined}>
                        {r.label} ({r.score < 0 ? `−${-r.score}` : `+${r.score}`})
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </SectionCard>
        ))}
      </div>

      <SectionCard
        title="상담"
        action={
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/consultations">상담관리</Link>
          </Button>
        }
      >
        {detail.consultationsError ? (
          <p className="text-label-1 text-red-600">상담 이력을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>
        ) : detail.consultations.length === 0 ? (
          <p className="text-label-1 text-slate-500">상담 이력 없음</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>채널</TableHead>
                <TableHead>상태</TableHead>
                <TableHead>주제</TableHead>
                <TableHead>신청일</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.consultations.map((c) => (
                <TableRow key={c.id} className="text-label-1">
                  <TableCell>{CONSULTATION_CHANNEL_LABELS[c.channel] ?? c.channel}</TableCell>
                  <TableCell>{consultationStatusLabel(c)}</TableCell>
                  <TableCell className="max-w-md whitespace-pre-wrap break-words">{c.requestedTopic ?? "-"}</TableCell>
                  <TableCell>
                    {new Date(c.createdAt).toLocaleString("ko-KR", {
                      timeZone: "Asia/Seoul",
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard
        title="이력서 · 자기소개서"
        action={
          <Button size="sm" variant="outline" asChild>
            <Link href={`/admin/resumes`}>양식 관리</Link>
          </Button>
        }
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-label-2 text-slate-400">이력서 수</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.resumeSummary.resumeCount}</p>
          </div>
          <div>
            <p className="text-label-2 text-slate-400">자소서 수</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">{detail.resumeSummary.coverLetterCount}</p>
          </div>
          <div>
            <p className="text-label-2 text-slate-400">대표이력서 완성도</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">
              {detail.resumeSummary.primaryResume ? `${detail.resumeSummary.primaryResume.completeness}%` : "-"}
            </p>
          </div>
          <div>
            <p className="text-label-2 text-slate-400">최근 AI 첨삭일</p>
            <p className="mt-1 text-title-3 font-bold text-slate-800">
              {detail.resumeSummary.lastAiReviewedAt ? kstDate(detail.resumeSummary.lastAiReviewedAt) : "-"}
            </p>
          </div>
        </div>
        {detail.resumeSummary.primaryResume ? (
          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-label-1">
            <p className="font-semibold text-slate-800">{detail.resumeSummary.primaryResume.title}</p>
            <p className="mt-1 text-slate-500">
              희망직무 {detail.resumeSummary.primaryResume.desiredJobTitle ?? "-"} · 최근수정{" "}
              {kstDate(detail.resumeSummary.primaryResume.updatedAt)}
            </p>
            {detail.resumeSummary.targetJobIds.length > 0 && (
              <p className="mt-1 text-slate-400">지원할 공고 연결 {detail.resumeSummary.targetJobIds.length}건</p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-label-1 text-slate-500">아직 작성한 이력서가 없습니다.</p>
        )}
      </SectionCard>

      <SectionCard title="취업 준비도 (부족한 조건)">
        {detail.careerGapSummaries.length === 0 ? (
          <p className="text-label-1 text-slate-500">아직 취업 준비도 분석 이력이 없습니다.</p>
        ) : (
          <div className="space-y-3">
            {detail.careerGapSummaries.map((summary) => (
              <div key={summary.id} className="rounded-lg bg-slate-50 p-3 text-label-1">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-slate-800">
                    {summary.occupationName ?? "직업 미지정"}
                    {summary.destinationName ? ` · ${summary.destinationName}` : ""}
                  </p>
                  <span className="text-body-1 font-bold text-brand-blue-600">{summary.readinessScore}점</span>
                </div>
                <p className="mt-1 text-slate-500">
                  가장 부족한 조건 · {summary.topGapName ?? "-"} ·{" "}
                  {crmEligibleJobText(summary.currentEligibleJobCount, summary.eligibleSampleCap)} · 분석일{" "}
                  {kstDate(summary.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
