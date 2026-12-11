"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Mail, PenLine, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Region, ResumeDetail, ResumeSectionCode } from "@/types";
import { labelRegion } from "@/lib/labels";
import { formatPhone } from "@/lib/utils/phone";
import { resolveShownSections } from "@/lib/resume/shown-sections";
import { koreanAge, periodText } from "@/lib/app-shell/resume-view";
import { getMyResumeDetailAction } from "@/features/resume/resume-actions";
import { ResumePreview } from "@/features/resume/resume-preview";
import { AppSheet } from "./app-sheet";

/*
  앱 이력서 미리보기(확정안 resume.tsx PreviewSheet, 12/9 fbd7a38). 화면 전체 판에 종이 한 장(흰 카드 · 그림자 · 사진 칸 · 굵은 구역 제목, 넓은 간격).
  - 내용은 그 이력서 그대로(구역 순서는 웹 미리보기 · 인쇄와 같은 resolveShownSections). 빈 구역은 점선 상자 "… 비어 있어요 · 채우기"
  - 아래: 고치기 · PDF로 저장. 앱 웹뷰는 window.print 를 받지 않아, 부른 쪽이 saveAppPdf(app-pdf.ts)로 연다 —
    새 앱 빌드는 앱 인쇄창(인쇄 전용 사본 AppResumePrintCopy), 옛 빌드는 휴대폰 브라우저의 인쇄 화면(/print/{토큰}).
  목록에서 열면 이 판이 이력서를 읽어 온다(getMyResumeDetailAction, 본인 것만). 고치기 화면에서 열면 지금 적은 값을 받는다.
*/

/** 인쇄 전용 사본(화면에는 안 보이고 인쇄 때만). 판(body 아래 portal) 밖, 화면 흐름 안에 두어야 여러 장으로 나뉘어 찍힌다 */
export function AppResumePrintCopy({ detail }: { detail: ResumeDetail | null }) {
  if (!detail) return null;
  return (
    <div className="hidden print:block">
      <ResumePreview detail={detail} />
    </div>
  );
}

const BLOCK_NAMES: Record<string, string> = {
  SUMMARY: "한 줄 소개",
  EXPERIENCE: "경력",
  EDUCATION: "학력",
  QUALIFICATION: "보유 자격",
  TRAINING: "교육 · 훈련",
  SKILLS: "할 수 있는 일",
  EXTRA: "봉사 · 수상 등",
};
/**
 * 큰 글씨: 종이 폭이 좁아져(약 245px) 이름 · 기간(발급처 · 날짜) 두 칸을 한 줄에 두면 이름이 몇 글자씩 접힌다.
 * 그때만 오른쪽 칸을 아래 줄로 내린다(확정안 일자리 카드 회사 · 거리처럼). 보통 크기는 한 줄 그대로
 */
const bigWrap = "[html[data-ah-big]_&]:flex-wrap [html[data-ah-big]_&]:gap-y-0";

const EMPTY_SUBJECT: Record<string, string> = {
  SUMMARY: "한 줄 소개가",
  EXPERIENCE: "경력이",
  EDUCATION: "학력이",
  QUALIFICATION: "보유 자격이",
  TRAINING: "교육 · 훈련이",
  SKILLS: "할 수 있는 일이",
  EXTRA: "추가 경력이",
};

export function AppResumePreviewSheet({
  resumeId,
  title,
  detail: given,
  onClose,
  onEdit,
  onPrint,
  onMail,
  mailing,
}: {
  resumeId: string;
  title: string;
  /** 고치기 화면에서 열 때 지금 적은 값. 없으면 읽어 온다 */
  detail?: ResumeDetail;
  onClose: () => void;
  /** 고치기 화면에서 열었을 때: 고치기 · 채우기는 판만 닫는다 */
  onEdit?: (section?: string) => void;
  /** PDF로 저장: 부른 쪽이 saveAppPdf 로 연다(앱 인쇄창이면 인쇄 사본을 깔고 판이 닫힌 뒤) */
  onPrint: (detail: ResumeDetail) => void;
  /** 내 메일로 보내기(12/10). 주면 "PDF로 저장" 자리에 이 단추가 오고, PDF로 저장은 그 아래 글씨 단추로 남는다 — 판은 닫지 않고 부른 쪽이 결과 팝업을 띄운다 */
  onMail?: () => void;
  mailing?: boolean;
}) {
  const [loaded, setLoaded] = useState<ResumeDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (given) return;
    let alive = true;
    getMyResumeDetailAction(resumeId)
      .then((d) => {
        if (!alive) return;
        if (d) setLoaded(d);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [given, resumeId]);
  const detail = given ?? loaded;

  return (
    <AppSheet page label="이력서 미리보기" onClose={onClose}>
      {(close) => {
        const print = () => {
          if (!detail) return;
          onPrint(detail);
          close();
        };
        const editHref = (section?: string) => `/resume/${resumeId}/edit${section ? `?go=${section}` : ""}`;
        const fillLink = (section: string) => {
          const text = (
            <>
              {EMPTY_SUBJECT[section]} 비어 있어요
              <span className="shrink-0 font-semibold text-baro-blue">채우기</span>
            </>
          );
          const cls = "flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-left text-body-2 text-slate-600";
          return onEdit ? (
            <button
              type="button"
              onClick={() => {
                onEdit(section);
                close();
              }}
              className={cls}
            >
              {text}
            </button>
          ) : (
            <Link href={editHref(section)} className={cls}>
              {text}
            </Link>
          );
        };
        return (
          <>
            <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
              <h2 className="min-w-0 truncate text-body-1 font-semibold text-slate-900">{title || "미리보기"}</h2>
              <button type="button" aria-label="닫기" onClick={close} className="flex size-12 shrink-0 items-center justify-center text-slate-800">
                <X className="size-6" aria-hidden />
              </button>
            </div>
            <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto bg-baro-field px-4 pt-4 pb-6">
              {detail ? (
                <Paper detail={detail} fillLink={fillLink} />
              ) : (
                <p role={failed ? "alert" : "status"} className="rounded-lg bg-white px-6 py-16 text-center text-body-2 text-slate-600">
                  {failed ? "이력서를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요." : "이력서를 불러오는 중…"}
                </p>
              )}
            </div>
            {/* 다음 할 일: 고치기 · PDF로 저장 */}
            <div className="mx-auto w-full max-w-xl shrink-0 bg-white px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-1px_0_rgba(15,23,42,0.06)]">
              <div className="grid grid-cols-2 gap-2">
                {onEdit ? (
                  <button
                    type="button"
                    onClick={() => {
                      onEdit();
                      close();
                    }}
                    className="flex h-14 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-body-1 font-semibold text-slate-900"
                  >
                    <PenLine className="size-5" aria-hidden />
                    고치기
                  </button>
                ) : (
                  <Link href={editHref()} className="flex h-14 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-body-1 font-semibold text-slate-900">
                    <PenLine className="size-5" aria-hidden />
                    고치기
                  </Link>
                )}
                {onMail ? (
                  <button
                    type="button"
                    disabled={!detail || mailing}
                    aria-busy={mailing}
                    onClick={onMail}
                    className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <Mail className="size-5" aria-hidden />
                    {mailing ? "보내는 중…" : "내 메일로 보내기"}
                  </button>
                ) : (
                  <button type="button" disabled={!detail} onClick={print} className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
                    <Download className="size-5" aria-hidden />
                    PDF로 저장
                  </button>
                )}
              </div>
              {/* 메일을 쓸 때도 PDF로 저장은 남긴다(가입 메일이 없는 회원 · 메일이 안 될 때) */}
              {onMail && (
                <button
                  type="button"
                  disabled={!detail || mailing}
                  onClick={print}
                  className="mt-1 flex h-11 w-full items-center justify-center gap-1.5 text-body-2 font-medium text-slate-600 disabled:text-slate-400"
                >
                  <Download className="size-4" aria-hidden />
                  PDF로 저장
                </button>
              )}
            </div>
          </>
        );
      }}
    </AppSheet>
  );
}

/** 종이 한 장. 머리(사진 · 이름 · 나이 · 희망 · 연락처) 아래 구역을 이력서 순서대로 */
function Paper({ detail, fillLink }: { detail: ResumeDetail; fillLink: (section: string) => React.ReactNode }) {
  const { resume: r, experiences, educations, qualifications, trainings, skills, items } = detail;
  const order = resolveShownSections(r.sectionCodes, detail.template?.sections);
  // 봉사 · 수상 카드 하나가 PROJECT · ACTIVITY 를 함께 받는다(웹 편집기와 같다). 둘 다 있어도 한 번만
  const keys = [...new Set(order.filter((c) => c !== "BASIC_INFO").map((c: ResumeSectionCode) => (c === "PROJECT" || c === "ACTIVITY" ? "EXTRA" : String(c))))].filter((k) => k in BLOCK_NAMES);

  const block = (key: string, children: React.ReactNode) => (
    <section key={key} className="mt-10 [html[data-ah-big]_&]:mt-7">
      <h3 className="border-b border-slate-300 pb-2 text-body-1 font-bold text-slate-900">{BLOCK_NAMES[key]}</h3>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  );
  const body = (key: string): React.ReactNode => {
    switch (key) {
      case "SUMMARY":
        return r.summary?.trim() ? <p className="text-body-2 break-keep whitespace-pre-line text-slate-900">{r.summary}</p> : fillLink(key);
      case "EXPERIENCE":
        if (!experiences.length) return r.hasNoWorkExperience ? <p className="text-body-2 text-slate-700">경력 없음</p> : fillLink(key);
        return experiences.map((c) => (
          <div key={c.id}>
            <p className={cn("flex items-baseline justify-between gap-2", bigWrap)}>
              <span className="min-w-0 text-body-1 font-semibold break-keep text-slate-900">{c.companyName || "회사 이름 없음"}</span>
              <span className="shrink-0 text-body-3 text-slate-600">{periodText(c.startDate, c.endDate, c.isCurrent)}</span>
            </p>
            {(c.position || c.jobTitle || c.department) && <p className="text-body-2 text-slate-700">{[c.department, c.position || c.jobTitle].filter(Boolean).join(" · ")}</p>}
            {c.responsibilities?.trim() && <p className="mt-1 text-body-2 break-keep whitespace-pre-line text-slate-800">{c.responsibilities}</p>}
            {c.achievements?.trim() && <p className="mt-1 text-body-2 break-keep whitespace-pre-line text-slate-800">{c.achievements}</p>}
          </div>
        ));
      case "EDUCATION":
        if (!educations.length) return fillLink(key);
        return educations.map((e) => (
          <div key={e.id}>
            <p className={cn("flex items-baseline justify-between gap-2", bigWrap)}>
              <span className="min-w-0 text-body-1 font-semibold break-keep text-slate-900">{e.schoolName || e.educationType}</span>
              <span className="shrink-0 text-body-3 text-slate-600">{[e.graduationDate?.slice(0, 7).replace("-", "."), e.graduationStatus].filter(Boolean).join(" ")}</span>
            </p>
            {(e.major || (e.schoolName && e.educationType)) && <p className="text-body-2 text-slate-700">{[e.educationType && e.schoolName ? e.educationType : "", e.major].filter(Boolean).join(" · ")}</p>}
          </div>
        ));
      case "QUALIFICATION":
        if (!qualifications.length) return fillLink(key);
        return qualifications.map((l) => (
          <p key={l.id} className={cn("flex justify-between gap-2 text-body-2", bigWrap)}>
            <span className="min-w-0 font-medium break-keep text-slate-900">{l.name}</span>
            <span className="shrink-0 text-slate-600">{[l.issuer, l.acquiredAt?.slice(0, 7).replace("-", ".")].filter(Boolean).join(" · ")}</span>
          </p>
        ));
      case "TRAINING":
        if (!trainings.length) return fillLink(key);
        return trainings.map((t) => (
          <p key={t.id} className={cn("flex justify-between gap-2 text-body-2", bigWrap)}>
            <span className="min-w-0 font-medium break-keep text-slate-900">{t.courseName}</span>
            <span className="shrink-0 text-slate-600">{t.institution}</span>
          </p>
        ));
      case "SKILLS":
        if (!skills.length) return fillLink(key);
        return (
          <p className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <span key={s.id} className="rounded-full bg-slate-100 px-2.5 py-1 text-body-3 font-medium text-slate-800">
                {s.name}
              </span>
            ))}
          </p>
        );
      case "EXTRA":
        // 봉사 · 수상은 앱 고치기에 칸이 없어(웹 편집에서) 비어도 채우기 상자를 두지 않는다
        if (!items.length) return <p className="text-body-2 text-slate-500">적은 것이 없어요</p>;
        return items.map((it) => (
          <div key={it.id}>
            <p className="text-body-1 font-semibold break-keep text-slate-900">{it.title}</p>
            {(it.organization || it.description) && <p className="text-body-2 break-keep text-slate-700">{[it.organization, it.description].filter(Boolean).join(" · ")}</p>}
          </div>
        ));
      default:
        return null;
    }
  };

  return (
    // 큰 글씨: 종이 양옆 24→20px · 위아래 32→24px, 구역 사이도 줄인다(확정안 큰 글씨 여백 .p-6 과 같은 비율, 12/10)
    <article className="rounded-lg bg-white px-6 py-8 shadow-[0_2px_12px_rgba(15,23,42,0.08)] [html[data-ah-big]_&]:px-5 [html[data-ah-big]_&]:py-6">
      <p className="text-center text-title-3 font-bold tracking-[0.3em] text-slate-900">이력서</p>
      <div className="mt-7 flex gap-4 [html[data-ah-big]_&]:mt-5">
        {r.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.photoUrl} alt="증명사진" className="h-24 w-[4.5rem] shrink-0 rounded-md object-cover ring-1 ring-slate-200 [html[data-ah-big]_&]:h-20 [html[data-ah-big]_&]:w-15" />
        ) : (
          <span className="flex h-24 w-[4.5rem] shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 text-slate-400 [html[data-ah-big]_&]:h-20 [html[data-ah-big]_&]:w-15">
            <UserRound className="size-8" aria-hidden />
            <span className="text-caption-1">사진</span>
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className={r.name ? "text-title-3 font-bold text-slate-900" : "text-title-3 font-bold text-slate-400"}>{r.name || "이름 없음"}</p>
          <p className="mt-0.5 text-body-3 text-slate-700">
            {r.birthDate && (
              <span className="block">
                {r.birthDate.slice(0, 4)}년생 (만 {koreanAge(r.birthDate)}세)
              </span>
            )}
            {r.desiredJobTitle && (
              <span className="block">
                희망 <b className="font-semibold text-slate-900">{r.desiredJobTitle}</b>
              </span>
            )}
          </p>
          {/* 큰 글씨(확정안 12/9): 칸이 좁아 번호가 쪼개지고 메일이 잘려, 이름표 아래에 값을 한 줄씩(번호는 한 덩어리, 메일은 길면 아무 데서나 넘긴다) */}
          <dl className="mt-2 grid grid-cols-[3.5rem_1fr] gap-y-1 text-body-3 [html[data-ah-big]_&]:grid-cols-1 [html[data-ah-big]_&]:gap-y-0">
            <dt className="text-slate-500 [html[data-ah-big]_&]:mt-1.5">휴대폰</dt>
            <dd className="text-slate-900 [html[data-ah-big]_&]:whitespace-nowrap">{r.phone ? formatPhone(r.phone) : "-"}</dd>
            <dt className="text-slate-500 [html[data-ah-big]_&]:mt-1.5">이메일</dt>
            <dd className="truncate text-slate-900 [html[data-ah-big]_&]:break-all [html[data-ah-big]_&]:whitespace-normal">{r.email || "-"}</dd>
            <dt className="text-slate-500 [html[data-ah-big]_&]:mt-1.5">희망지역</dt>
            <dd className="text-slate-900">{r.desiredRegion ? labelRegion(r.desiredRegion as Region) : "-"}</dd>
          </dl>
        </div>
      </div>
      {keys.map((k) => block(k, body(k)))}
    </article>
  );
}
