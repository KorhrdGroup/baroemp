"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { askLogin, isGuest } from "./guest";

/** 확정안(12/7)에는 지원금 · 이력서 · 마이 · 직업진단 · 상담 신청 시안이 있어, 웹사이트 주소 대신 그 화면으로 보낸다. */
const FINAL_SCREENS: Record<string, string> = { "/support": "/zz-home/final/support", "/resume": "/zz-home/final/resume", "/mypage": "/zz-home/final/my", "/mypage/bookmarks": "/zz-home/final/my/jobs?tab=saved", "/mypage/points": "/zz-home/final/my/points", "/mypage/account": "/zz-home/final/my/account", "/onboarding/profile": "/zz-home/final/onboarding", "/assessment": "/zz-home/final/assessment", "/consulting": "/zz-home/final/consulting" };

/*
  시안 밖 화면 막기(12/3). 지원금 · 이력서 · 마이 · 로그인처럼 앱 시안이 아직 없는 화면(이 사이트의 /zz-home 밖 주소)으로 가는
  링크를 누르면 넘어가지 않고 "아직 준비 중인 화면" 알림만 띄운다. 테스트 참가자가 시안 밖 웹 화면으로 빠지지 않게.
  공고 원문(고용24 등 다른 사이트) 링크는 그대로 둔다. 창 전체 capture 단계에서 막아 Next Link 의 이동보다 먼저 멈춘다.
*/
export function OutsideNoticeHost() {
  const [n, setN] = useState(0);
  const router = useRouter();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      // 확정안 로그인 전(12/7): 지원금 상세는 로그인하고 본다
      if (/^(\/zz-home\/final)?\/support\/[^/]+$/.test(url.pathname) && isGuest()) {
        e.preventDefault();
        askLogin("supportDetail");
        return;
      }
      if (url.pathname.startsWith("/zz-home")) return;
      e.preventDefault();
      // 확정안 로그인 전(12/7): 마이 · 로그인 · 가입은 준비 중 알림 대신 로그인 시트
      const reason = url.pathname === "/mypage" ? "my" : url.pathname === "/resume" ? "resume" : ["/login", "/signup"].includes(url.pathname) ? "login" : null;
      if (reason && askLogin(reason)) return;
      if (location.pathname.startsWith("/zz-home/final")) {
        const to = FINAL_SCREENS[url.pathname] ?? (url.pathname.startsWith("/support/") ? `/zz-home/final${url.pathname}` : null);
        if (to) {
          router.push(isGuest() ? `${to}?who=new` : to);
          return;
        }
      }
      setN((x) => x + 1);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, [router]);
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => setN(0), 2600);
    return () => clearTimeout(t);
  }, [n]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--zz-toast-bottom,5.25rem)+env(safe-area-inset-bottom))] z-50 flex justify-center px-5">
      {n > 0 && (
        <p key={n} className="zz-toast w-full max-w-md rounded-2xl bg-slate-900/95 px-4 py-3.5 shadow-lg">
          <span className="block text-body-1 font-semibold text-white">아직 준비 중인 화면이에요</span>
          <span className="block text-body-3 text-slate-300">아직 시안이 없는 화면이에요</span>
        </p>
      )}
    </div>
  );
}
