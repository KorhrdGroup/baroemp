"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { ChevronLeft, Search, User } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { MY_POINT_TITLE } from "@/lib/points/labels";
import { HOME_AB_COOKIE, homeAbShown } from "@/lib/experiments/home-ab";
import { AppLoginLink } from "./app-login-sheet";
import { AppTextScaleSwitch } from "./app-text-scale";

/*
  앱 전용 위쪽 줄. 웹의 큰 머리글(메뉴 · 로그인 단추) 대신:
  - 홈: 로고 + 검색 · 마이
  - 아래 탭 첫 화면(일자리 · 지원금 · 이력서 · 마이): 화면 안 제목을 쓰고 위쪽 줄은 비움
  - 그 밖의 화면: ← 뒤로 + 제목
  모바일웹에는 그리지 않는다(레이아웃이 앱 요청일 때만 넣는다).
  고정(sticky)하지 않는다 — 편집기 · 진단처럼 화면 안에 자기 고정 줄이 있는 곳과 겹치지 않게(웹 머리글도 휴대폰에서는 고정이 아니다).
*/
const TAB_ROOTS = new Set(["/jobs", "/benefits", "/resume", "/mypage"]);
/**
 * 자기 머리(AppScreenHeader "← 마이", 위로 밀어도 남음)를 그리는 앱 하위 화면(12/8 3차, 확정안 my.tsx · attendance.tsx · help.tsx).
 * 여기서는 위쪽 줄을 그리지 않고 상태바 자리만 비운다(머리가 두 줄로 겹치지 않게)
 */
// 지원제도 상세(12/9 8차, 확정안 SupportDetail "← 지원금")도. 결과(/benefits/result/…)는 앱에서 지원금 탭으로 돌려보낸다
// 공고 상세(12/9 6차, 확정안 DetailB "← 뒤로")도. 일자리 지도(/jobs/map, 12/9 9차)도 위에 떠 있는 동네 · 검색 막대를 스스로 그린다
// 이력서 고치기(12/9 10차, 확정안 ResumeEdit "← 이력서" · 저장 상태 · 완성도)도
// 필수 동의 화면(/consent, 12/10)도 — 뒤로 갈 곳이 없고(동의 전에는 다른 화면이 이리로 돌려보낸다) 화면 안에 제목이 있다
// 사장님 화면(12/10, 확정안 boss.tsx — 탭 첫 화면 Head · 하위 화면 ← 뒤로)도. 사장님 이용 규칙(/employer/rules)은 약관처럼 ← 뒤로 + 제목
// 가입 뒤 내 정보 입력(/onboarding/profile)도 — 화면 안에 자기 줄(← · 분류 이름 · 나중에 하기)이 있어, 위쪽 줄까지 두면 선택지가 그만큼 아래로 밀려 가려졌다
const SELF_HEADED = /^\/(consent|onboarding\/profile|mypage\/(jobs|settings|account|attendance|points|points\/use|activity|blocked)|support|benefits\/(?!result\/)[^/]+|jobs\/[^/]+|resume\/[^/]+\/edit|cover-letter\/(?:new|[^/]+\/edit)|consulting|assessment(?:\/(?:ai|result\/[^/]+))?|employer(?!\/rules(?:\/|$))(?:\/.*)?)$/;

const TITLES: [RegExp, string][] = [
  [/^\/jobs\//, "공고 상세"],
  [/^\/benefits\//, "지원금"],
  [/^\/resume\//, "이력서"],
  [/^\/cover-letter/, "자기소개서"],
  [/^\/assessment/, "직업진단"],
  [/^\/consulting/, "취업 상담"],
  [/^\/mypage\/points/, MY_POINT_TITLE],
  [/^\/mypage\//, "마이"],
  [/^\/login/, "로그인"],
  [/^\/signup/, "회원가입"],
  [/^\/find-/, "계정 찾기"],
  [/^\/onboarding/, "내 정보 입력"],
  [/^\/privacy/, "개인정보처리방침"],
  [/^\/terms/, "이용약관"],
  [/^\/location-terms/, "위치기반서비스 약관"],
  [/^\/employer\/rules/, "사장님 이용 규칙"],
  [/^\/marketing-consent/, "마케팅 수신 동의"],
];

const noSubscribe = () => () => {};
function readHomeAbCookie(): string | undefined {
  return document.cookie.split("; ").find((c) => c.startsWith(`${HOME_AB_COOKIE}=`))?.slice(HOME_AB_COOKIE.length + 1);
}

/**
 * signedIn: 홈 위쪽 줄 오른쪽을 로그인 전에는 "로그인" 글자로(확정안 12/7), 회원은 검색 · 마이
 * homeVariant · homeAbShare: 홈 A/B(lib/experiments/home-ab.ts). B 홈은 검색 대신 글씨 작게 · 크게를 둔다.
 * 레이아웃은 화면을 옮겨도 다시 그려지지 않아, 홈에 올 때마다 쿠키를 다시 읽는다(처음 연 화면이 홈이 아니어도 맞게).
 */
export function AppTopBar({ signedIn = false, homeVariant = "a", homeAbShare = 0 }: { signedIn?: boolean; homeVariant?: "a" | "b"; homeAbShare?: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const homeB = useSyncExternalStore(noSubscribe, () => homeAbShown(readHomeAbCookie(), homeAbShare) === "b", () => homeVariant === "b");

  if (pathname === "/") {
    return (
      <header data-track-zone="상단바" className="bg-baro-field pt-[env(safe-area-inset-top)]">
        {/* 확정안 머리: 가운데 max-w-xl, 왼쪽 20px · 오른쪽 8px, 로고 18px(시안 variant-a.tsx 101-102). 종(알림함)은 알림함이 생기면 */}
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between pr-2 pl-5">
          <Link href="/" aria-label="홈" className="flex h-11 items-center">
            <Logo height={18} priority />
          </Link>
          {homeB ? (
            <div className="flex items-center gap-1">
              <AppTextScaleSwitch />
              {signedIn ? (
                <Link href="/mypage" aria-label="마이" className="flex size-11 items-center justify-center rounded-full text-slate-800">
                  <User className="size-6" strokeWidth={2} />
                </Link>
              ) : (
                <AppLoginLink href="/login" className="flex h-12 items-center px-2 text-body-2 font-medium text-slate-800">
                  로그인
                </AppLoginLink>
              )}
            </div>
          ) : signedIn ? (
            <div className="flex items-center gap-1">
              <Link href="/jobs" aria-label="일자리 검색" className="flex size-11 items-center justify-center rounded-full text-slate-800">
                <Search className="size-6" strokeWidth={2} />
              </Link>
              <Link href="/mypage" aria-label="마이" className="flex size-11 items-center justify-center rounded-full text-slate-800">
                <User className="size-6" strokeWidth={2} />
              </Link>
            </div>
          ) : (
            // 확정안 손님: 로그인 화면으로 넘기지 않고 로그인 시트(네이버 · 카카오 · 이메일)를 띄운다
            <AppLoginLink href="/login" className="flex h-12 items-center px-3 text-body-2 font-medium text-slate-800">
              로그인
            </AppLoginLink>
          )}
        </div>
      </header>
    );
  }

  // 아래 탭 첫 화면(일자리 · 지원금 · 이력서 · 마이)은 화면 안에 이미 큰 제목(PageHead)이 있어 위쪽 줄은 상태바 자리만 비운다. 자기 머리가 있는 하위 화면도.
  if (TAB_ROOTS.has(pathname) || SELF_HEADED.test(pathname)) {
    return <div aria-hidden className="bg-white pt-[env(safe-area-inset-top)]" />;
  }

  const title = TITLES.find(([re]) => re.test(pathname))?.[1] ?? "";
  const goBack = () => {
    // 알림이나 바깥 링크로 바로 들어와 돌아갈 곳이 없으면 홈으로.
    if (window.history.length > 1) router.back();
    else router.push("/");
  };
  return (
    <header data-track-zone="상단바" className="border-b border-slate-100 bg-white pt-[env(safe-area-inset-top)]">
      <div className="relative flex h-14 items-center justify-center px-14">
        <button
          type="button"
          onClick={goBack}
          aria-label="뒤로"
          className="absolute left-1.5 flex size-11 items-center justify-center rounded-full text-slate-900"
        >
          <ChevronLeft className="size-7" strokeWidth={2} />
        </button>
        <p className="truncate text-body-1 font-bold text-slate-900">{title}</p>
      </div>
    </header>
  );
}
