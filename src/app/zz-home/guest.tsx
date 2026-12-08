"use client";

import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { SheetFrame } from "./motion";

/*
  확정안 로그인 전(12/7). 주소에 ?who=new 를 붙여 연 확정안 홈 · 목록이 "손님" 표시를 남기고,
  손님이 찜 · 지원 · 마이 · 로그인 · 가입을 누르면 넘어가는 대신 "로그인하고 이어서 하기" 시트를 띄운다.
  상세 주소에는 who 가 없어 표시를 sessionStorage 로 이어 간다. 주소가 /zz-home/final 일 때만 보므로 A · B · C 는 그대로.
  시트의 로그인 단추를 누르면 손님 표시를 지우고 회원 화면으로 바뀐다(시안이라 실제 로그인은 하지 않는다).
*/
const KEY = "zz-guest-final";
const OPEN = "zz-login-open";
export type LoginReason = "save" | "apply" | "my" | "resume" | "support" | "supportDetail" | "login";

export function isGuest() {
  try {
    return location.pathname.startsWith("/zz-home/final") && sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** 확정안 홈 · 목록에 하나. 손님 주소면 표시를 남기고, 회원 주소면 지운다. */
export function GuestMark({ v, isNew }: { v: string; isNew: boolean }) {
  useEffect(() => {
    if (v !== "final") return;
    if (isNew) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  }, [v, isNew]);
  return null;
}

/** 손님이면 로그인 시트를 띄우고 true(누른 일은 하지 않는다). */
export function askLogin(reason: LoginReason) {
  if (!isGuest()) return false;
  window.dispatchEvent(new CustomEvent<LoginReason>(OPEN, { detail: reason }));
  return true;
}

const COPY: Record<LoginReason, { title: string; body: string }> = {
  save: { title: "찜하려면 로그인해 주세요", body: "찜한 공고를 모아 보고, 교육포인트도 받아요." },
  apply: { title: "지원하려면 로그인해 주세요", body: "지원한 공고를 기록해 두고, 교육포인트도 받아요." },
  my: { title: "로그인하고 내 정보를 보세요", body: "찜 · 지원한 공고와 교육포인트를 한곳에서 봐요." },
  support: { title: "지원금 찾기는 로그인하고 해요", body: "고른 조건을 저장해 두고, 찾은 지원제도를 언제든 다시 봐요." },
  supportDetail: { title: "지원금 자세한 내용은 로그인하고 봐요", body: "지원 대상 · 신청 방법 · 필요한 서류까지 확인하고, 찜해 두고 다시 봐요." },
  resume: { title: "이력서는 로그인하고 써요", body: "써 둔 이력서를 저장해 두고, 지원할 때 바로 꺼내 써요." },
  login: { title: "로그인하고 시작해요", body: "희망 지역 · 직종에 맞는 공고를 골라 드리고, 교육포인트를 쌓아 드려요." },
};

/** 로그인 시트. 단추 모양 · 순서는 실제 로그인 화면(features/auth/handoff-ui SocialButtons)과 같게. layout 에 하나. */
export function LoginSheetHost() {
  const [reason, setReason] = useState<LoginReason | null>(null);
  const router = useRouter();
  useEffect(() => {
    const on = (e: Event) => setReason((e as CustomEvent<LoginReason>).detail);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  if (!reason) return null;

  const login = (close: () => void) => {
    sessionStorage.removeItem(KEY);
    close();
    const url = new URL(location.href);
    if (url.searchParams.get("who") === "new") {
      url.searchParams.delete("who");
      router.replace(url.pathname + url.search, { scroll: false });
    }
  };
  const btn = "flex h-14 w-full items-center justify-center gap-2 rounded-xl text-body-1 font-semibold";

  return (
    <SheetFrame label="로그인" onClose={() => setReason(null)} className="px-5 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">{COPY[reason].title}</h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">{COPY[reason].body}</p>
          <div className="mt-6 flex flex-col gap-2">
            <button type="button" onClick={() => login(close)} className={`${btn} bg-[#03C75A] text-white`}>
              <svg viewBox="0 0 20 20" aria-hidden className="size-3.5" fill="currentColor">
                <path d="M13.5 10.7 6.2 0H0v20h6.5V9.3L13.8 20H20V0h-6.5z" />
              </svg>
              네이버로 시작하기
            </button>
            <button type="button" onClick={() => login(close)} className={`${btn} bg-[#FEE500] text-[#191600]`}>
              <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] translate-y-[0.5px]" fill="currentColor">
                <path d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7-.2.7-.7 2.6-.8 3-.1.5.2.5.4.4.2-.1 2.7-1.8 3.8-2.6.6.1 1.2.1 1.9.1 5.5 0 10-3.6 10-8s-4.5-8-10-8z" />
              </svg>
              카카오로 시작하기
            </button>
          </div>
          <button type="button" onClick={() => login(close)} className="mt-2 flex h-12 w-full items-center justify-center text-body-2 font-medium text-slate-700 underline underline-offset-4">
            이메일로 로그인
          </button>
          <button type="button" onClick={close} className="flex h-12 w-full items-center justify-center text-body-2 font-medium text-slate-600">
            나중에 할게요
          </button>
        </>
      )}
    </SheetFrame>
  );
}

const noSubscribe = () => () => {};
/**
 * 공고의 "집에서 약 ○km". 로그인 전(확정안 손님)에는 집을 모르니 거리 대신 guest(보통 동네 이름)를 쓴다(12/7).
 * then = 회원일 때 거리 뒤에 붙일 말. A · B · C 는 손님 표시가 없어 늘 거리.
 */
export function Distance({ km, guest = null, then = "" }: { km: number; guest?: ReactNode; then?: string }) {
  const g = useSyncExternalStore(noSubscribe, isGuest, () => false);
  // "집에서 약 0.3km"는 한 덩어리로(12/8 큰 글씨에서 "집에서 / 약 0.3km"로 갈라졌다)
  return <>{g ? guest : `집에서\u00a0약\u00a0${km}km${then}`}</>;
}
