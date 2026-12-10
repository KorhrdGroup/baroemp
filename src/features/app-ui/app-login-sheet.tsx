"use client";

import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNativeLogin } from "@/features/auth/handoff-ui";
import { cn } from "@/lib/utils";
import { AppSheet } from "./app-sheet";
import { askLogin, LOGIN_SHEET_OPEN_EVENT, setLoginHostSignedIn, type LoginAsk, type LoginReason } from "./app-login-ask";

/*
  앱 로그인 시트(확정안 guest.tsx askLogin · LoginSheetHost 를 옮김, 12/8).
  로그인 전 손님이 찜 · 지원 · 마이 · 이력서 · 지원금 상세 · 로그인을 누르면 화면을 넘기는 대신 "로그인하고 이어서 하기" 시트를 띄운다.
  - askLogin(reason): 손님이면 시트를 띄우고 true(누른 일은 하지 않는다). 회원이거나 웹(호스트가 없음)이면 false 라 부른 쪽이 하던 일을 그대로 한다.
  - AppLoginSheetHost: (site)/layout 이 앱일 때만 하나 둔다. 로그인 여부는 서버가 준 값(signedIn)으로 본다.
  단추는 실제 로그인 화면(features/auth/handoff-ui SocialButtons)과 같은 길이다: 앱 로그인(카카오톡 · 네이버 앱)이 든 빌드면 그 자리에서 바로,
  아니면 웹 로그인(/auth/login/{provider})으로. 이메일은 로그인 화면으로. 셋 다 지금 화면을 next 로 넘긴다.
*/

// askLogin · 로그인 여부 기억은 app-login-ask.ts(아래 탭처럼 웹과 함께 쓰는 곳이 시트 코드를 끌어오지 않게 떼어 냄)
export { askLogin, type LoginReason } from "./app-login-ask";
const OPEN_EVENT = LOGIN_SHEET_OPEN_EVENT;

const COPY: Record<LoginReason, { title: string; body: string }> = {
  save: { title: "찜하려면 로그인해 주세요", body: "찜한 공고를 모아 보고, 교육포인트도 받아요." },
  apply: { title: "지원하려면 로그인해 주세요", body: "지원한 공고를 기록해 두고, 교육포인트도 받아요." },
  my: { title: "로그인하고 내 정보를 보세요", body: "찜 · 지원한 공고와 교육포인트를 한곳에서 봐요." },
  support: { title: "지원금 찾기는 로그인하고 해요", body: "고른 조건을 저장해 두고, 찾은 지원제도를 언제든 다시 봐요." },
  supportDetail: {
    title: "지원금 자세한 내용은 로그인하고 봐요",
    body: "지원 대상 · 신청 방법 · 필요한 서류까지 확인하고, 찜해 두고 다시 봐요.",
  },
  assessResult: { title: "진단 결과는 로그인하고 봐요", body: "이 기기에서 받은 직업진단 결과를 내 계정에 모아 두고, 언제든 다시 봐요." },
  resume: { title: "이력서는 로그인하고 써요", body: "써 둔 이력서를 저장해 두고, 지원할 때 바로 꺼내 써요." },
  employer: { title: "사장님 모드는 로그인하고 써요", body: "사업자를 확인하고 구인 공고를 올려 지원자를 바로 받아요." },
  login: { title: "로그인하고 시작해요", body: "희망 지역 · 직종에 맞는 공고를 골라 드리고, 교육포인트를 쌓아 드려요." },
};

/** 교육포인트를 숨긴 때(POINTS_HIDDEN, pointsVisible) 쓰는 본문. 포인트를 약속하지 않는다 */
const COPY_NO_POINTS: Partial<Record<LoginReason, string>> = {
  save: "찜한 공고를 모아 보고, 마감 전에 다시 봐요.",
  apply: "지원한 공고를 기록해 두고, 진행 상황을 한곳에서 봐요.",
  my: "찜 · 지원한 공고를 한곳에서 봐요.",
  login: "희망 지역 · 직종에 맞는 공고를 골라 드려요.",
};

export function AppLoginSheetHost({ signedIn, apple, showPoints }: { signedIn: boolean; apple: boolean; showPoints: boolean }) {
  // path: 시트를 연 화면. 다른 화면으로 넘어가면(이메일로 로그인 등) 시트는 저절로 사라진다
  const [open, setOpen] = useState<{ reason: LoginReason; path: string; next: string } | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setLoginHostSignedIn(signedIn);
    return () => {
      setLoginHostSignedIn(null);
    };
  }, [signedIn]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const { reason, next } = (e as CustomEvent<LoginAsk>).detail;
      setOpen({ reason, path: window.location.pathname, next: next ?? window.location.pathname + window.location.search });
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  // 다른 화면으로 넘어가면 연 시트를 잊는다. 남겨 두면 이메일 로그인에 갔다가 뒤로 왔을 때 닫았던 시트가 저절로 다시 뜬다(12/8 리뷰)
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (open) setOpen(null);
  }

  if (!open || open.path !== pathname || signedIn) return null;
  return (
    <LoginSheet
      key={open.next + open.reason}
      reason={open.reason}
      next={open.next}
      apple={apple}
      body={showPoints ? COPY[open.reason].body : (COPY_NO_POINTS[open.reason] ?? COPY[open.reason].body)}
      onClose={() => setOpen(null)}
    />
  );
}

function LoginSheet({
  reason,
  next,
  apple,
  body,
  onClose,
}: {
  reason: LoginReason;
  next: string;
  apple: boolean;
  body: string;
  onClose: () => void;
}) {
  const q = `?next=${encodeURIComponent(next)}`;
  const naver = useNativeLogin("naver", q);
  const kakao = useNativeLogin("kakao", q);
  const appleLogin = useNativeLogin("apple", q);
  // 한쪽 로그인이 진행 중이면 다른 쪽 단추도 막는다(둘이 겹쳐 나중 결과로 엉뚱하게 이동하지 않게)
  const anyBusy = naver.busy || kakao.busy || appleLogin.busy;
  const guard = (onClick: (e: MouseEvent<HTMLAnchorElement>) => void) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (anyBusy) {
      e.preventDefault();
      return;
    }
    onClick(e);
  };
  const btn = "flex h-14 w-full items-center justify-center gap-2 rounded-xl text-body-1 font-semibold";

  return (
    <AppSheet label="로그인" onClose={onClose} locked={anyBusy} className="px-5 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">{COPY[reason].title}</h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">{body}</p>
          <div className="mt-6 flex flex-col gap-2">
            {/* OAuth 시작은 서버 라우트로 넘어가는 전체 페이지 이동이라 <a> (SocialButtons 와 같다) */}
            <SocialLink
              href={`/auth/login/naver${q}`}
              busy={naver.busy}
              onClick={guard(naver.onClick)}
              className={cn(btn, "bg-[#03C75A] text-white")}
            >
              <svg viewBox="0 0 20 20" aria-hidden className="size-3.5" fill="currentColor">
                <path d="M13.5 10.7 6.2 0H0v20h6.5V9.3L13.8 20H20V0h-6.5z" />
              </svg>
              네이버로 시작하기
            </SocialLink>
            <SocialLink
              href={`/auth/login/kakao${q}`}
              busy={kakao.busy}
              onClick={guard(kakao.onClick)}
              className={cn(btn, "bg-[#FEE500] text-[#191600]")}
            >
              <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] translate-y-[0.5px]" fill="currentColor">
                <path d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7-.2.7-.7 2.6-.8 3-.1.5.2.5.4.4.2-.1 2.7-1.8 3.8-2.6.6.1 1.2.1 1.9.1 5.5 0 10-3.6 10-8s-4.5-8-10-8z" />
              </svg>
              카카오로 시작하기
            </SocialLink>
            {/*
              애플 로그인: 확정안 시트에는 없지만 실제 로그인 화면(SocialButtons)과 같게 둔다. 앱스토어 심사(4.8)가 카카오 · 네이버와 함께 요구한다.
              서버에 애플 키가 없으면(apple=false) 보이지 않는다.
            */}
            {apple && (
              <SocialLink
                href={`/auth/login/apple${q}`}
                busy={appleLogin.busy}
                onClick={guard(appleLogin.onClick)}
                className={cn(btn, "bg-black text-white")}
              >
                <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] -translate-y-[1px]" fill="currentColor">
                  <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.83.86-3.59 2.17-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.41 1.2-2.47-.03-.01-2.3-.88-2.32-3.51zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z" />
                </svg>
                Apple로 시작하기
              </SocialLink>
            )}
          </div>
          <Link
            href={`/login${q}`}
            className="mt-2 flex h-12 w-full items-center justify-center text-body-2 font-medium text-slate-700 underline underline-offset-4"
          >
            이메일로 로그인
          </Link>
          <button
            type="button"
            onClick={close}
            className="flex h-12 w-full items-center justify-center text-body-2 font-medium text-slate-600"
          >
            나중에 할게요
          </button>
        </>
      )}
    </AppSheet>
  );
}

function SocialLink({
  href,
  busy,
  onClick,
  className,
  children,
}: {
  href: string;
  busy: boolean;
  onClick: (e: MouseEvent<HTMLAnchorElement>) => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <a href={href} onClick={onClick} aria-busy={busy} className={cn(className, busy && "pointer-events-none opacity-60")}>
      {children}
    </a>
  );
}

/**
 * 로그인 · 가입 링크. 앱 손님이면 넘어가는 대신 로그인 시트(reason)를 띄우고, 회원 · 웹 · 스크립트가 깨기 전에는 링크 그대로 연다.
 * 확정안에서 손님 홈의 "로그인" · "회원가입하고 시작하기"가 시트를 띄우는 것과 같다.
 */
export function AppLoginLink({
  href,
  reason = "login",
  next,
  className,
  children,
}: {
  href: string;
  reason?: LoginReason;
  /** 로그인 뒤 갈 곳(없으면 지금 화면). 지원금 상세처럼 막은 그 화면으로 이어 갈 때 */
  next?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (askLogin(reason, next)) e.preventDefault();
      }}
    >
      {children}
    </Link>
  );
}
