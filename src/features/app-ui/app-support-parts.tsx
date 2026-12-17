"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { openExternalUrl } from "@/lib/app-shell/open-external";
import { splitAmountKey } from "@/lib/app-shell/support-view";
import { SUPPORT_ELIGIBILITY_GRADE_LABELS, type SupportEligibilityGrade } from "@/types";
import type { AppSupportCard } from "@/services/app-support.service";
import { toggleSupportBookmarkAction } from "@/features/support/support-actions";
import { SUPPORT_BOOKMARK_SYNC_EVENT } from "@/features/support/support-bookmark-button";
import { askLogin } from "./app-login-ask";

/*
  앱 지원금 화면 조각(확정안 support.tsx 의 OrgMark · AmountText · GradeBadge · SaveSupport · ProgramCard · Header, 12/9 8차).
  웹 지원금 카드(features/support/support-program-card.tsx)는 그대로 두고 앱에서만 쓴다.
*/

/** 적합 등급 표시. 앱은 파랑 하나만(확정안 12/7): 높은 가능성만 파랑, 나머지는 회색 */
const GRADE: Record<SupportEligibilityGrade, string> = {
  HIGH: "bg-baro-blue-50 text-baro-blue-600",
  MEDIUM: "bg-baro-field text-slate-700",
  CHECK_REQUIRED: "bg-baro-field text-slate-700",
  LOW: "bg-baro-field text-slate-500",
};

/**
 * 정부 · 공공기관이 아님을 밝히는 말(구글 플레이 "정부 정보" 정책 · 애플 2.3.1, 12/11 스토어 검수).
 * 지원금 탭 맨 아래와 지원제도 상세의 출처 문구 아래에 같은 말로 둔다.
 */
const SUPPORT_NOT_GOV_NOTE =
  "바로취업은 정부·공공기관이 아니에요. 지원제도 정보는 각 운영기관이 공개한 자료를 모아 안내하고, 신청과 지급은 운영기관이 직접 해요.";

/** 원본 출처로 가는 글자 링크. 앱에서는 휴대폰 브라우저로 열린다 */
export function OfficialSourceLink({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <a
      href={url}
      onClick={(e) => {
        e.preventDefault();
        openExternalUrl(url);
      }}
      className="inline-flex min-h-11 items-center gap-1 text-body-3 font-semibold text-baro-blue-600 underline underline-offset-4"
    >
      {children}
      <ExternalLink className="size-4 shrink-0" aria-hidden />
    </a>
  );
}

/** "정부 · 공공기관이 아님" + 원본 출처 링크. 지원금을 보여 주는 화면 아래에 둔다(홈은 서버 쪽이라 문구가 아니라 이 조각을 쓴다) */
export function SupportSourceNote({ url, label, className }: { url: string; label: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-body-3 break-keep text-slate-500">{SUPPORT_NOT_GOV_NOTE}</p>
      <OfficialSourceLink url={url}>{label}</OfficialSourceLink>
    </div>
  );
}

/** 기관 로고(중앙부처만), 없으면 글자. */
export function OrgMark({ name, logo, className }: { name: string; logo?: string; className?: string }) {
  return logo ? (
    <Image src={logo} alt={name} width={96} height={24} className={cn("h-6 w-auto self-start", className)} />
  ) : (
    <span className={cn("min-w-0 truncate text-body-3 font-semibold text-slate-700", className)}>{name}</span>
  );
}

/* 금액 글에서 핵심만 파랗게(홈 지원금 카드 · 웹 support-bento 와 같은 규칙) */
export function AmountText({ amount }: { amount: string }) {
  const { before, key, after } = splitAmountKey(amount);
  if (key === undefined) return amount;
  return (
    <>
      {before}
      <span className="text-atomic-blue-600">{key}</span>
      {after}
    </>
  );
}

export function GradeBadge({ grade }: { grade: SupportEligibilityGrade }) {
  return (
    <span className={cn("shrink-0 rounded-md px-2 py-1 text-body-3 font-semibold whitespace-nowrap", GRADE[grade])}>
      {SUPPORT_ELIGIBILITY_GRADE_LABELS[grade]}
    </span>
  );
}

type SyncDetail = { supportProgramId: string; bookmarked: boolean };

/**
 * 찜(별, 공고 찜과 같은 모양). large = 상세 아래 단추(24px 별). 로그인 전이면 로그인 시트.
 * 회원은 웹 찜 단추(SupportBookmarkButton)와 같은 서버 동작 · 같은 알림(같은 지원금의 다른 별도 따라 바뀜)을 쓴다.
 * 저장이 끝나면 화면 기억을 새로 받는다: 찜 동작은 Next 화면 기억을 고치지 않아, 상세에서 찜하고 뒤로 가면 목록 별이 옛 상태였다(12/9 리뷰, app-my-jobs useUnsaved 와 같은 방식).
 */
export function SaveSupport({
  id,
  initial,
  className,
  large = false,
}: {
  id: string;
  initial: boolean;
  className?: string;
  large?: boolean;
}) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const onSync = (e: Event) => {
      const { detail } = e as CustomEvent<SyncDetail>;
      if (detail.supportProgramId === id) setOn(detail.bookmarked);
    };
    window.addEventListener(SUPPORT_BOOKMARK_SYNC_EVENT, onSync);
    return () => window.removeEventListener(SUPPORT_BOOKMARK_SYNC_EVENT, onSync);
  }, [id]);

  const broadcast = (bookmarked: boolean) =>
    window.dispatchEvent(new CustomEvent<SyncDetail>(SUPPORT_BOOKMARK_SYNC_EVENT, { detail: { supportProgramId: id, bookmarked } }));

  const toggle = () => {
    if (askLogin("save")) return;
    const next = !on;
    broadcast(next);
    startTransition(async () => {
      try {
        await toggleSupportBookmarkAction({ supportProgramId: id, action: next ? "add" : "remove" });
      } catch {
        broadcast(!next);
        return;
      }
      router.refresh();
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-label={on ? "찜 취소" : "찜하기"}
      aria-pressed={on}
      className={cn("flex size-11 items-center justify-center rounded-full", className)}
    >
      <span
        className={cn(
          "flex size-8 items-center justify-center rounded-full border",
          on ? "border-baro-blue-100 bg-baro-blue-50 text-baro-blue" : "border-border bg-white text-slate-400",
        )}
      >
        <Star className={cn(large ? "size-6" : "size-[18px]", on && "ah-pop fill-current")} aria-hidden />
      </span>
    </button>
  );
}

/**
 * 지원제도 카드: 기관 · 지역 / 제목 / 금액 / 맞는 조건 / 등급 · 신청기간. 등급이 없으면(로그인 전 예시) 조건 줄도 없다.
 * 누르면 상세. 손님은 상세 대신 로그인 시트(supportDetail)를 띄우고, 로그인하면 그 상세로 간다(확정안 outside.tsx, 12/9 "다 시안대로").
 */
export function ProgramCard({ card, graded, saved }: { card: AppSupportCard; graded: boolean; saved: boolean }) {
  return (
    <li className="relative">
      <Link
        href={`/benefits/${card.id}`}
        onClick={(e) => {
          if (askLogin("supportDetail", `/benefits/${card.id}`)) e.preventDefault();
        }}
        className="block rounded-card bg-white p-5"
      >
        <span className="flex min-w-0 items-center gap-2 pr-10 text-body-3 text-slate-600">
          <OrgMark name={card.orgName} logo={card.logo} />
          {card.region && (
            <>
              <span aria-hidden>·</span>
              <span className="shrink-0">{card.region}</span>
            </>
          )}
        </span>
        <span className="mt-2.5 block text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{card.title}</span>
        {card.amount && (
          <span className="mt-1 line-clamp-2 text-title-3 font-semibold break-keep text-slate-900">
            <AmountText amount={card.amount} />
          </span>
        )}
        {graded && card.grade && (
          <>
            {/* 웹 카드와 같은 말(matchedReasonLine): 한정 대상은 "답하신 대상에 해당할 수 있어요"로 단정하지 않는다(12-10) */}
            {(card.okNames.length > 0 || card.okTail) && (
              <span className="mt-2 flex items-start gap-1.5 text-body-2 break-keep text-slate-700">
                <Check className="mt-1 size-4 shrink-0 text-slate-500" aria-hidden />
                <span>
                  {card.okNames.join(" · ")}
                  {card.okTail ?? (card.okNames.length > 0 ? " 조건이 맞아요" : "")}
                </span>
              </span>
            )}
            <span className="mt-3 flex items-center justify-between gap-3">
              <GradeBadge grade={card.grade} />
              <span className="min-w-0 truncate text-body-3 text-slate-600">{card.period}</span>
            </span>
          </>
        )}
      </Link>
      <SaveSupport id={card.id} initial={saved} className="absolute top-3 right-2" />
    </li>
  );
}

/** 탭 첫 화면 머리(위로 밀어도 남음). 상태바 자리(앱 위쪽 줄이 비워 둔 흰 칸)를 같은 회색으로 덮는다(앱 마이 머리와 같은 방식). */
export function SupportHeader({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-16 items-center pr-2 pl-5">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">{title}</h1>
      </div>
    </header>
  );
}
