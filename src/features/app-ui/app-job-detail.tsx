"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, CheckCircle2, ChevronDown, Clock, Coins, ExternalLink, MapPin, Phone, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { JobDescription } from "@/features/jobs/job-description";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { openExternalUrl } from "@/lib/app-shell/open-external";
import {
  appJobFinishWhere,
  appJobGoSourceText,
  WELFARE_JOB_DATA_URL,
  type AppDirectApply,
  type AppJobDetailData,
} from "@/lib/app-shell/job-detail-view";
import { formatTelUrl } from "@/lib/utils/phone";
import { trackJobApplyClickAction } from "@/features/jobs/job-actions";
import { clearJobApplicationAction, reportJobApplicationAction } from "@/features/jobs/job-application-actions";
import { JobNoticeCard } from "@/features/jobs/job-notice-card";
import { JobViewTracker } from "@/features/jobs/job-view-tracker";
import { CancelApplyButton } from "@/features/employer/cancel-apply-button";
import { BlockEmployerButton, UnblockEmployerButton } from "@/features/employer/block-employer-button";
import { announcePoints } from "@/features/points/points-toast";
import { AppScreenHeader } from "./app-screen-header";
import { askLogin } from "./app-login-ask";
import { OfficialSourceLink } from "./app-support-parts";
import { useSavedJobs } from "./app-home-parts";
import { AppJobWorkMap } from "./app-job-work-map";
import { AppAppliedSheet } from "./app-applied-sheet";
import { AppApplyRecordedSheet, canAskJobAlert } from "./app-job-alert-offer";
import type { JobAlertOffer } from "@/services/job-alert.service";
import type { JobNoticeState } from "@/services/kakao-notice.service";
import { AppJobInsight } from "./app-job-insight";
import type { JobInsight } from "@/lib/jobs/job-insight";

/*
  앱 공고 상세(확정안 detail-views.tsx DetailB v="final" + detail.tsx ApplyBar, 12/9 6차). 웹 상세(features/jobs/job-detail-view.tsx)는 그대로.
  회색 바탕에 흰 카드 넷: 공고 머리(회사 · 지역 / 제목 / 꼬리표 · 마감) → 근무 조건(그림 줄) → 모집 요강 → 상세 설명.
  아래 줄: 찜하기(별) + 지원하러 가기.
  - 지원하러 가기(외부 공고): 확정안처럼 그 자리에서 지원 기록을 남기고(마이 "지원" · 교육포인트 알림) 단추를 "고용24에서 지원하기"로 바꾼다.
    바로 새 창으로 넘기면 포인트 알림을 못 본다(확정안 설명). 이미 지원 기록이 있으면 처음부터 바뀐 단추.
  - 사장님 직접 공고: 웹 상세와 같은 갈래(내 공고 관리 · 숨김 · 지원 완료 · 마감 · 바로 지원하기).
  - 손님: 공고는 보고(앱 확정안), 찜 · 지원에서 로그인 시트. 로그인 뒤 이 상세로 돌아온다.
  근무 조건 카드 아래 작은 지도(확정안 WorkMap, h-40): 공고에 좌표(jobs.lat · lng)가 있을 때만(app-job-work-map, 12/9).
*/
export function AppJobDetail({
  job,
  viewerId,
  isBookmarked,
  applied: initialApplied,
  directApply,
  insight = null,
  alertOffer = null,
  notice = null,
  noticeVerifyHref = null,
  hired = false,
}: {
  /** 이 공고를 "합격했어요"로 표시했는지(진행 상황 알림을 묻지 않는다) */
  hired?: boolean;
  /** 카카오톡 알림 신청 상태(마감 전 · 진행 상황, 12-17) */
  notice?: JobNoticeState | null;
  noticeVerifyHref?: string | null;
  job: AppJobDetailData;
  /** 지원한 뒤 권할 카카오톡 공고 알림(이미 켰거나 받을 수 없으면 null) */
  alertOffer?: JobAlertOffer | null;
  /** "이 일자리 합격 준비" 카드(12/11 시안). 없으면 카드를 그리지 않는다. */
  insight?: JobInsight | null;
  viewerId: string | null;
  isBookmarked: boolean;
  /** 이 공고에 지원 기록(job_applications)이 있는지 */
  applied: boolean;
  directApply: AppDirectApply | null;
}) {
  const facts = [
    { icon: Coins, label: "급여", value: job.pay },
    { icon: CalendarDays, label: "근무 요일", value: job.days },
    { icon: Clock, label: "근무 시간", value: job.hours },
    { icon: MapPin, label: "일하는 곳", value: job.place },
  ].filter((f) => f.value);
  const terms = [
    { label: "고용 형태", value: job.workType },
    { label: "경력", value: job.career },
    { label: "학력", value: job.education },
    // 웹 상세 "우대·필요 자격"(확정안에는 없지만 요양보호사처럼 자격이 핵심인 공고가 많아 남긴다, 12/9 리뷰)
    { label: "우대·필요 자격", value: job.qualifications },
    { label: "마감일", value: job.deadlineText },
    { label: "공고 출처", value: job.sourceLabel },
  ].filter((t) => t.value);
  const card = "rounded-card bg-white p-6";
  const isPhone = Boolean(job.sourceUrl?.startsWith("tel:"));
  const tel = isPhone ? formatTelUrl(job.sourceUrl ?? "") : "";
  const isWelfare = job.externalSource === "ssis_welfare";

  return (
    // ah-detail: 앱 포인트 알림을 아래 단추 줄 위로 올리는 표시(globals.css). ah-tight: 큰 글씨일 때 여백을 줄인다(확정안 detail-views.tsx 12/10)
    <div className="ah-detail ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      <JobViewTracker jobId={job.id} />
      {/* 바로 지원하기를 마치고 돌아왔을 때(?applied=1) 지원 완료 안내 · 쌓인 포인트 */}
      {directApply && <AppAppliedSheet companyName={job.company} alertOffer={alertOffer} />}
      <AppScreenHeader fallback="/jobs" />
      {job.hiddenLabel && (
        <p className="mx-5 mb-2 rounded-xl bg-amber-50 px-4 py-3 text-body-3 font-medium break-keep text-amber-800">
          숨김 상태인 공고예요 (사유: {job.hiddenLabel})
        </p>
      )}
      {directApply?.blocked && (
        <p role="status" className="mx-5 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 text-body-2 font-semibold break-keep text-amber-900">
          차단한 사장님 공고예요
          <UnblockEmployerButton jobId={job.id} className="inline-flex min-h-11 items-center" />
        </p>
      )}
      <div className="space-y-4 px-5 pt-2 pb-8">
        <section className={card}>
          <p className="text-body-2 break-keep text-slate-600">
            {job.company}
            {job.location && (
              <>
                {" · "}
                <span className="font-medium text-slate-800">{job.location}</span>
              </>
            )}
          </p>
          <h1 className="mt-1.5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{job.title}</h1>
          {/* 마감(D-4 · 상시채용)도 꼬리표로 첫 화면에. 7일 안이면 목록 카드처럼 빨갛게(확정안 12/3) */}
          <p className="mt-3 flex flex-wrap gap-1.5">
            {job.tags.map((t) => (
              <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
                {t}
              </span>
            ))}
            <span className={cn("rounded-md bg-baro-field px-2 py-1 text-body-3", job.urgent ? "font-semibold text-baro-danger" : "font-medium text-slate-700")}>
              {job.deadline}
            </span>
          </p>
        </section>

        {/* 근무 조건 줄이 하나도 없으면 카드째 뺀다(지도를 못 불러오면 제목만 남은 빈 카드가 되지 않게) */}
        {facts.length > 0 && (
          <section className={card}>
            <h2 className="text-title-3 font-semibold text-slate-900">근무 조건</h2>
            <ul className="mt-4 space-y-4">
              {facts.map(({ icon: Icon, label, value }) => (
                <li key={label} className="flex gap-3">
                  {/* 12/11: 회색 동그라미 바탕은 빼고 아이콘만 */}
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center">
                    <Icon className="size-5 text-slate-600" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-body-3 text-slate-600">{label}</span>
                    <span className="block text-body-1 font-medium break-keep text-slate-900">{value}</span>
                  </span>
                </li>
              ))}
            </ul>
            {job.coords && <AppJobWorkMap lat={job.coords.lat} lng={job.coords.lng} category={job.category} className="mt-4 h-40 rounded-2xl" />}
          </section>
        )}

        <section className={card}>
          <h2 className="text-title-3 font-semibold text-slate-900">모집 요강</h2>
          <dl className="mt-2 divide-y divide-slate-100">
            {terms.map((t) => (
              <div key={t.label} className="flex gap-4 py-3.5">
                {/* 이름 칸은 확정안 Terms 와 같은 w-20. 긴 이름("우대·필요 자격")은 낱말에서 줄을 바꾼다 */}
                <dt className="w-20 shrink-0 text-body-2 break-keep text-slate-600">{t.label}</dt>
                <dd className="min-w-0 text-body-2 font-medium break-keep text-slate-900">{t.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <JobNoticeCard jobId={job.id} state={notice} applied={initialApplied && !hired} verifyHref={noticeVerifyHref} />

        {(job.description || job.qualificationRequirements || job.requirements) && (
          <section id="job-description" className={cn(card, "scroll-mt-16")}>
            <h2 className="text-title-3 font-semibold text-slate-900">상세 설명</h2>
            <div className="mt-3">
              {job.description && <JobDescription text={job.description} className="text-body-2 text-slate-800" />}
              {/* 사장님 공고의 우대 사항(웹 상세는 따로 구역). 확정안에는 없어 상세 설명 아래에 붙인다 */}
              {job.requirements && (
                <p className="mt-4 text-body-2 break-keep whitespace-pre-line text-slate-800">
                  <span className="font-semibold">우대 사항</span>
                  {"\n"}
                  {job.requirements}
                </p>
              )}
              {job.qualificationRequirements && (
                <p className="mt-4 text-body-3 break-keep whitespace-pre-line text-slate-600">필요 자격: {job.qualificationRequirements}</p>
              )}
            </div>
          </section>
        )}

        {/* 12/11 시안: 상세 설명 아래 "이 일자리 합격 준비" — 공고 글 · 같은 직종 공고 통계 · 직종별 연결 */}
        {insight && <AppJobInsight insight={insight} signedIn={Boolean(viewerId)} />}

        {/* 출처 안내(웹 상세와 같은 내용). 사장님 공고는 거짓 공고 신고 */}
        {directApply ? (
          <div className="space-y-2 pt-2 text-center text-body-3 break-keep text-slate-600">
            <p>
              사장님이 바로취업에 직접 올린 공고예요. {job.company}
              {job.contactName ? ` · 담당 ${job.contactName}` : ""}
            </p>
            {!directApply.isOwner && (
              <p className="flex flex-wrap items-start justify-center gap-x-4">
                <Link href={`/jobs/${job.id}/report`} className="inline-flex min-h-11 items-center font-semibold text-slate-500 underline">
                  거짓 공고 신고
                </Link>
                {viewerId && !directApply.blocked && (
                  <BlockEmployerButton jobId={job.id} inApp className="inline-flex min-h-11 items-center" />
                )}
              </p>
            )}
          </div>
        ) : (
          (job.sourceUrl || isWelfare) && (
            <div className="pt-2 text-center text-body-3 break-keep text-slate-600">
              <p>
                이 공고는 {job.sourceLabel || "외부"}에서 제공한 정보예요.{" "}
                {isPhone ? `지원은 시설${tel ? `(${tel})` : ""}에 전화로 문의해 주세요.` : job.sourceUrl ? "지원은 원본 공고에서 마무리해요." : ""}
              </p>
              <p className="mt-1 text-slate-500">바로취업은 정부·공공기관이 아니에요.</p>
              {/* 원본 출처로 가는 링크(구글 플레이 "정부 정보" 정책). 사회복지시설 공고는 공고마다 원문 화면이 없어 자료를 내주는 곳으로 */}
              <OfficialSourceLink url={isWelfare || !job.sourceUrl ? WELFARE_JOB_DATA_URL : job.sourceUrl}>
                {isWelfare ? "출처: 공공데이터포털 (www.data.go.kr)" : `출처: ${job.sourceLabel || "외부"} 원본 공고 보기`}
              </OfficialSourceLink>
            </div>
          )
        )}
      </div>

      <ApplyBar
        job={job}
        viewerId={viewerId}
        isBookmarked={isBookmarked}
        initialApplied={initialApplied}
        directApply={directApply}
        alertOffer={alertOffer}
      />
    </div>
  );
}

/** 아래 고정 줄(확정안 ApplyBar v="b", 찜은 별): 찜하기 + 지원 단추. 지원 기록을 남기면 위에 안내 한 줄 */
function ApplyBar({
  job,
  viewerId,
  isBookmarked,
  initialApplied,
  directApply,
  alertOffer,
}: {
  job: AppJobDetailData;
  viewerId: string | null;
  isBookmarked: boolean;
  initialApplied: boolean;
  directApply: AppDirectApply | null;
  alertOffer: JobAlertOffer | null;
}) {
  const router = useRouter();
  const saves = useSavedJobs(viewerId, isBookmarked ? [job.id] : []);
  const saved = saves.saved.has(job.id);
  const [applied, setApplied] = useState(initialApplied);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** 지원 기록 뒤 카카오톡 공고 알림을 묻는 시트(쌓인 포인트도 그 안에) */
  const [recorded, setRecorded] = useState<{ points: number; offer: JobAlertOffer } | null>(null);
  const isPhone = Boolean(job.sourceUrl?.startsWith("tel:"));

  /** 손님: 로그인 시트. 시트를 띄울 수 없으면(서버가 본 로그인 상태와 잠깐 엇갈린 때) 로그인 화면으로(찜 useSavedJobs 와 같다) */
  const login = (next?: string) => {
    if (!askLogin("apply", next)) router.push(`/login?next=${encodeURIComponent(next ?? location.pathname + location.search)}`);
  };

  /**
   * 지원하러 가기: 회원은 지원 기록(포인트) → 단추가 "고용24에서 지원하기"로.
   * "지원 클릭" 통계(trackJobApplyClickAction)는 실제로 원본으로 넘어갈 때(goSource) 한 번만 남긴다(웹과 같은 뜻, 12/9 리뷰)
   */
  const record = () => {
    if (!viewerId) return login();
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const { pointsGranted } = await reportJobApplicationAction({ jobId: job.id, status: "applied" });
        setApplied(true);
        // "진행 상황 알림 받기"가 바로 보이게(카카오톡으로 받기 카드)
        router.refresh();
        // 공고 알림을 물을 때는 포인트를 시트 안에 적는다(알림과 시트가 겹치지 않게). 묻지 않으면 늘 하던 알림
        if (canAskJobAlert(alertOffer)) setRecorded({ points: pointsGranted ?? 0, offer: alertOffer });
        else if (pointsGranted) announcePoints(pointsGranted, "지원 기록");
      } catch {
        setError("지원 기록을 남기지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      }
    });
  };

  /** 잘못 눌렀을 때 지원 기록 지우기(웹 상세의 "표시 취소"와 같다 — 앱 마이 지원 탭은 단계만 바꾼다) */
  const clear = () => {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        await clearJobApplicationAction({ jobId: job.id });
        setApplied(false);
        router.refresh();
      } catch {
        setError("기록을 지우지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      }
    });
  };

  /** 원본 공고로(이동은 누른 그 순간에 — 기다린 뒤 열면 아이폰 앱이 새 창을 막는다, job-apply-button 과 같은 이유) */
  const showHowToApply = () => {
    const box = document.getElementById("job-description");
    const how = [...(box?.querySelectorAll("h3") ?? [])].find((h) => /접수|지원 방법|문의/.test(h.textContent ?? ""));
    (how?.parentElement ?? box)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const goSource = () => {
    if (!job.sourceUrl) return;
    void trackJobApplyClickAction({ jobId: job.id, anonymousId: getOrCreateAnonymousId() }).catch(() => {});
    if (isPhone) window.location.href = job.sourceUrl;
    else openExternalUrl(job.sourceUrl);
  };

  const main = "flex h-14 flex-1 items-center justify-center gap-1.5 rounded-xl text-body-1 font-semibold";
  let action: React.ReactNode;
  let note: React.ReactNode = null;
  /** 지원 완료 + 지원 취소처럼 단추가 두 줄이면 찜 단추를 위에 맞춘다(한 줄이면 확정안처럼 가운데) */
  let stacked = false;
  if (directApply) {
    if (directApply.isOwner) {
      action = (
        <Link href="/employer" className={cn(main, "bg-baro-blue text-white")}>
          내 공고 관리하기
        </Link>
      );
    } else if (directApply.hidden) {
      action = <span className={cn(main, "bg-slate-100 text-slate-500")}>숨겨진 공고예요</span>;
    } else if (directApply.blocked && !(directApply.myStatus && directApply.myStatus !== "cancelled")) {
      action = <span className={cn(main, "bg-slate-100 text-slate-500")}>차단한 사장님 공고예요</span>;
    } else if (directApply.myStatus && directApply.myStatus !== "cancelled") {
      stacked = true;
      action = (
        <span className="flex min-w-0 flex-1 flex-col">
          {/* 세로로 쌓으면 flex-1 이 높이를 0 기준으로 잡아 단추가 납작해진다(12/10 실기기) → 높이를 고정(flex-none) */}
          <Link href="/mypage/jobs?tab=applied" className={cn(main, "w-full flex-none border border-baro-blue bg-white text-baro-blue")}>
            <CheckCircle2 className="size-5 shrink-0 [html[data-ah-big]_&]:hidden" aria-hidden />
            지원 완료 · 현황 보기
          </Link>
          <CancelApplyButton jobId={job.id} />
        </span>
      );
    } else if (!directApply.canApply) {
      action = <span className={cn(main, "bg-slate-100 text-slate-500")}>마감된 공고예요</span>;
    } else {
      action = viewerId ? (
        <Link href={`/jobs/${job.id}/apply`} className={cn(main, "bg-baro-blue text-white")}>
          바로 지원하기
        </Link>
      ) : (
        <button type="button" onClick={() => login(`/jobs/${job.id}/apply`)} className={cn(main, "bg-baro-blue text-white")}>
          바로 지원하기
        </button>
      );
    }
  } else if (applied) {
    note = (
      <p role="status" className="ah-detail-note mx-auto max-w-xl px-5 pt-3 text-body-2 break-keep text-slate-700">
        지원 기록을 남겼어요.{" "}
        {job.sourceUrl ? `실제 지원은 ${appJobFinishWhere(job.externalSource, job.sourceUrl)} 마무리해 주세요. ` : ""}
        <button type="button" onClick={clear} disabled={pending} className="inline-flex min-h-11 items-center font-medium text-slate-500 underline underline-offset-2">
          기록 지우기
        </button>
      </p>
    );
    action = job.sourceUrl ? (
      // 큰 글씨(확정안 detail.tsx 12/10): "고용24에서 지원하기"가 단추 테두리에 붙어 그림을 뺀다. 좁은 휴대폰에서 넘치지 않게 한 줄 고정(nowrap)은 하지 않는다
      <button type="button" onClick={goSource} className={cn(main, "border border-slate-800 bg-white px-3 text-slate-900")}>
        {appJobGoSourceText(job.externalSource, job.sourceUrl)}
        {isPhone ? <Phone className="size-5 shrink-0 [html[data-ah-big]_&]:hidden" aria-hidden /> : <ExternalLink className="size-5 shrink-0 [html[data-ah-big]_&]:hidden" aria-hidden />}
      </button>
    ) : (
      <span className={cn(main, "bg-slate-100 text-slate-700")}>지원 기록 완료</span>
    );
  } else if (job.closed) {
    // 마감이 지난 외부 공고는 사장님 공고처럼 막는다(포인트도 마감 전 공고에만 준다)
    action = <span className={cn(main, "bg-slate-100 text-slate-500")}>마감된 공고예요</span>;
  } else if (!job.sourceUrl) {
    // 원문 주소 · 전화가 없는 공고(드묾): 지원할 길이 없어 기록 · 포인트를 남기지 않는다(12/9 리뷰)
    // 버튼 자리에 안 눌리는 회색 글만 있으면 고장처럼 보여, 누르면 상세 설명의 "접수 방법"(없으면 상세 설명 처음)으로 내려 준다.
    action = (
      <button type="button" onClick={showHowToApply} className={cn(main, "border border-slate-300 bg-white px-3 text-slate-900")}>
        지원 방법 보기
        <ChevronDown className="size-5 shrink-0 [html[data-ah-big]_&]:hidden" aria-hidden />
      </button>
    );
  } else {
    action = (
      <button type="button" onClick={record} disabled={pending} aria-busy={pending} className={cn(main, "bg-baro-blue text-white disabled:opacity-70")}>
        지원하러 가기
      </button>
    );
  }

  return (
    <>
      {recorded && <AppApplyRecordedSheet offer={recorded.offer} points={recorded.points} onClose={() => setRecorded(null)} />}
      {/* 아래 고정 줄이 본문 끝을 가리지 않게. 지원 기록 안내 줄 · 오류 줄이 붙으면 그만큼 더(12/9 리뷰) */}
      <div aria-hidden className={cn(
          note && error
            ? "h-[calc(13rem+env(safe-area-inset-bottom))]"
            : note || error
              ? "h-[calc(9.5rem+env(safe-area-inset-bottom))]"
              : stacked
                ? // 지원 완료 + 지원 취소 두 줄(약 129px): 맨 아래 "거짓 공고 신고"가 가리지 않게(애플 1.2)
                  "h-[calc(8.5rem+env(safe-area-inset-bottom))]"
                : "h-[calc(5.5rem+env(safe-area-inset-bottom))]",
        )} />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        {note}
        {error && (
          <p role="alert" className="mx-auto max-w-xl px-5 pt-3 text-body-2 break-keep text-baro-danger">
            {error}
          </p>
        )}
        <div className={cn("mx-auto flex max-w-xl gap-2 px-5 py-3", stacked ? "items-start" : "items-center")}>
          {/* 찜(확정안 12/7: 별). 손님이면 로그인 시트(useSavedJobs) */}
          <button
            type="button"
            aria-pressed={saved}
            onClick={() => saves.toggle(job.id)}
            className={cn(
              "flex h-14 shrink-0 items-center gap-1.5 rounded-xl border px-4 text-body-1 font-medium text-slate-800",
              saved ? "border-slate-800" : "border-slate-300",
            )}
          >
            <Star className={cn("size-5", saved && "fill-baro-blue text-baro-blue", saved && saves.popped === job.id && "ah-pop")} aria-hidden />
            {/* 두 글을 한 칸에 겹쳐 두고 하나만 보인다 — 찜하기 ↔ 찜 완료 사이 단추 너비가 바뀌지 않게(12/11 피드백) */}
            <span className="grid">
              <span className={cn("col-start-1 row-start-1", saved && "invisible")}>찜하기</span>
              <span className={cn("col-start-1 row-start-1", !saved && "invisible")}>찜 완료</span>
            </span>
          </button>
          {action}
        </div>
      </div>
    </>
  );
}
