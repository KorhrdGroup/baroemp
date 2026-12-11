"use client";

import Link from "next/link";
import { Check, ExternalLink, X } from "lucide-react";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { openExternalUrl } from "@/lib/app-shell/open-external";
import { supportBenefitText, supportTargetText, tidySourceText, type AppSupportDetailProgram } from "@/lib/app-shell/support-view";
import { labelEmploymentStatus } from "@/lib/labels";
import { SUPPORT_CATEGORY_LABELS } from "@/types";
import type { SupportMatchDetail } from "@/services/support-eligibility.service";
import { trackSupportApplyClickAction } from "@/features/support/support-actions";
import { SupportViewTracker } from "@/features/support/support-view-tracker";
import { SupportLongText } from "@/features/support/support-long-text";
import { AppScreenHeader } from "./app-screen-header";
import { askLogin } from "./app-login-ask";
import { AmountText, GradeBadge, OrgMark, SaveSupport, SUPPORT_NOT_GOV_NOTE } from "./app-support-parts";

/*
  앱 지원제도 상세(확정안 support.tsx SupportDetail, 12/9 8차). 웹 상세(features/support/support-detail-view.tsx)는 그대로.
  손님도 시안대로 상세까지 본다(제도 공개 정보만. 등급 · 내 조건 · 찜 여부는 싣지 않는다). 손님의 "내 조건과 비교"는 시안 손님 모양
  (안내 + "지원금 찾기" 단추 → 로그인 시트, 로그인 뒤 이 상세로), 찜은 로그인 시트, 공식 신청페이지는 시안대로 손님도 연다.
  위에서 아래로: 머리(기관 · 제목 · 금액 · 분야 · 등급) → 내 조건과 비교 → 지원 요강 → 필요서류 → 사업 상세, 아래에 찜 · 공식 신청페이지.
  회원의 "내 조건과 비교"는 웹 상세와 같은 계산(마지막 지원금 찾기 답, 없으면 취업 프로필)이다.
*/
export function AppSupportDetail({
  program,
  orgName,
  logo,
  regionText,
  match,
  isBookmarked,
  signedIn,
}: {
  program: AppSupportDetailProgram;
  orgName: string;
  logo?: string;
  regionText: string;
  match: SupportMatchDetail | null;
  isBookmarked: boolean;
  signedIn: boolean;
}) {
  const business = program.audience === "business";
  // 확정안: 신청 주소(applyUrl)가 있으면 그것부터, 없으면 원문 주소(12/9)
  const applyUrl = program.applyUrl || program.sourceUrl;
  const rows = [
    ["지원대상", supportTargetText(program.targetDescription, program.targetAgeMin, program.targetAgeMax, (program.employmentStatusTargets ?? []).map((s) => labelEmploymentStatus(s)))],
    ["지역", regionText],
    ["지원내용", supportBenefitText(program.benefitDescription, program.description, program.supportAmountText)],
    ["신청기간", program.applicationPeriod ?? "상시"],
    ["신청방법", program.applicationMethod],
    ["문의처", program.contact],
  ].filter((r): r is [string, string] => Boolean(r[1]));

  const apply = () => {
    // 웹 신청 단추(SupportApplyButton)와 같다: 기록은 기다리지 않고 보내 두고, 이동은 누른 그 순간에(앱은 휴대폰 브라우저로)
    void trackSupportApplyClickAction({ supportProgramId: program.id, anonymousId: getOrCreateAnonymousId() }).catch(() => {});
    if (applyUrl) openExternalUrl(applyUrl);
  };

  return (
    // ah-tight: 큰 글씨일 때 여백을 줄인다(globals.css, 확정안 support.tsx SupportDetail 12/10)
    // overflow-x-clip · wrap-anywhere: 공공데이터 원문에는 띄어쓰기 없는 긴 글("고용24>취업지원>취업역량강화>…")이 온다.
    // 한글은 낱말 중간에서 줄을 안 바꾸게 해 둬서(break-keep) 그런 글이 화면보다 넓어지면 화면이 옆으로 밀렸다(12/10 실기기)
    <div className="ah-detail ah-tight mx-auto min-h-dvh max-w-xl overflow-x-clip bg-baro-field wrap-anywhere">
      <SupportViewTracker supportProgramId={program.id} matchScore={match?.score} eligibilityGrade={match?.grade} />
      <AppScreenHeader label="지원금" fallback="/benefits" white />
      <section className="bg-white px-5 pt-3 pb-6">
        <span className="flex items-center gap-2 text-body-3 text-slate-600">
          <OrgMark name={orgName} logo={logo} />
          {program.departmentName && <span className="min-w-0 truncate">{program.departmentName}</span>}
        </span>
        <h1 className="mt-3 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{program.title}</h1>
        {program.supportAmountText && (
          <p className="mt-2 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">
            <AmountText amount={program.supportAmountText} />
          </p>
        )}
        <p className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
            {SUPPORT_CATEGORY_LABELS[program.category] ?? "기타"}
          </span>
          {signedIn && !business && match && <GradeBadge grade={match.grade} />}
        </p>
      </section>

      <div className="mt-2 space-y-2 pb-4">
        <section className="bg-white px-5 py-6">
          <h2 className="text-title-3 font-semibold text-slate-900">내 조건과 비교</h2>
          {!signedIn ? (
            // 시안 손님 모양(확정안 SupportDetail isNew): 안내 + 지원금 찾기 단추 → 로그인 시트(로그인 뒤 이 상세로)
            <>
              <p className="mt-2 text-body-2 break-keep text-slate-700">지원금 찾기를 하면 이 제도와 내 조건을 비교해 볼 수 있어요.</p>
              <button
                type="button"
                onClick={() => askLogin("support", `/benefits/${program.id}`)}
                className="mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
              >
                지원금 찾기
              </button>
            </>
          ) : business ? (
            // 사업주가 신청하는 제도는 웹 결과에서도 뺀다
            <p className="mt-2 text-body-2 break-keep text-slate-700">
              사업주가 신청하는 제도라 내 조건과 견주지 않았어요. 이 제도로 채용되면 일하는 분은 따로 신청하지 않아도 돼요.
            </p>
          ) : match ? (
            <ul className="mt-4 space-y-2">
              {match.matchedConditions.map((t) => (
                <li key={`ok-${t}`} className="flex items-start gap-2 text-body-1 break-keep text-slate-800">
                  <Check className="mt-0.5 size-5 shrink-0 text-baro-blue-600" aria-hidden />
                  <span>
                    {t} <span className="text-body-2 text-slate-600">충족</span>
                  </span>
                </li>
              ))}
              {match.checkRequiredConditions.map((t) => (
                <li key={`check-${t}`} className="flex items-start gap-2 text-body-1 break-keep text-slate-800">
                  <span className="flex size-5 shrink-0 items-center justify-center text-body-1 font-bold text-slate-500">?</span>
                  <span>
                    {t} <span className="text-body-2 text-slate-600">확인 필요</span>
                  </span>
                </li>
              ))}
              {/* 확정안에는 없지만 운영 판정에 있는 "부족" 조건(예: 연령 조건)도 같은 줄 모양으로 */}
              {match.missingConditions.map((t) => (
                <li key={`miss-${t}`} className="flex items-start gap-2 text-body-1 break-keep text-slate-800">
                  <X className="mt-0.5 size-5 shrink-0 text-slate-400" aria-hidden />
                  <span>
                    {t} <span className="text-body-2 text-slate-600">부족</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="mt-2 text-body-2 break-keep text-slate-700">지원금 찾기를 하면 이 제도와 내 조건을 비교해 볼 수 있어요.</p>
              <Link
                href="/benefits?start=1"
                className="mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
              >
                지원금 찾기
              </Link>
            </>
          )}
        </section>

        <section className="bg-white px-5 py-6">
          <h2 className="text-title-3 font-semibold text-slate-900">지원 요강</h2>
          <dl className="mt-3 divide-y divide-slate-100">
            {rows.map(([k, v]) => (
              <div key={k} className="flex gap-4 py-3">
                <dt className="w-18 shrink-0 text-body-2 text-slate-600">{k}</dt>
                <dd className="min-w-0 flex-1 text-body-2 font-medium break-keep whitespace-pre-line text-slate-900">{tidySourceText(v)}</dd>
              </div>
            ))}
          </dl>
        </section>

        {program.requiredDocuments?.length ? (
          <section className="bg-white px-5 py-6">
            <h2 className="text-title-3 font-semibold text-slate-900">필요서류</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {program.requiredDocuments.map((d) => (
                <li key={d} className="max-w-full rounded-lg bg-baro-field px-3 py-1.5 text-body-2 font-medium break-keep text-slate-800">
                  {d}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* 사업 상세(확정안: 늘 있는 칸, 본문 + 출처 문구). 아주 긴 원문(400자 넘음)만 6줄로 접고 "더보기"(웹 상세와 같은 SupportLongText) —
            공공데이터 본문은 신청서류 목록까지 한 칸에 와서 다 펼치면 아래 단추까지 몇 화면을 밀어야 한다 */}
        <section className="bg-white px-5 py-6">
          <h2 className="text-title-3 font-semibold text-slate-900">사업 상세</h2>
          {program.description && (
            <div className="mt-3">
              <SupportLongText text={program.description} className="text-body-2 break-keep text-slate-800" />
            </div>
          )}
          <p className="mt-5 text-body-3 break-keep text-slate-500">
            이 정보는 {orgName}에서 제공한 내용이에요.{applyUrl ? " 신청하면 공식 페이지로 이동해요." : ""}
          </p>
          <p className="mt-2 text-body-3 break-keep text-slate-500">{SUPPORT_NOT_GOV_NOTE}</p>
        </section>
      </div>

      <div aria-hidden className="h-[calc(5.5rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-5 py-3">
          <SaveSupport id={program.id} initial={isBookmarked} large className="size-14 shrink-0 rounded-xl border border-slate-300 [&>span]:border-0" />
          <button
            type="button"
            onClick={apply}
            disabled={!applyUrl}
            className="flex h-14 flex-1 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            공식 신청페이지 보기
            <ExternalLink className="size-5" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
