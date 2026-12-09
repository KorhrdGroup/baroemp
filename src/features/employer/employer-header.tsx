"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { ScreenScaleControl } from "@/features/home-draft/screen-scale-control";
import { signOutAction } from "@/features/auth/auth-actions";
import { siteConfig } from "@/lib/site-config";
import { cn } from "@/lib/utils";

/* 사장님 공간 메뉴. 지원자 화면은 공고마다 따로라 "내 공고"에서 들어간다. */
const NAV = [
  { href: "/employer", label: "내 공고", match: (p: string) => p === "/employer" || /^\/employer\/jobs\/[^/]+\/(applicants|edit)$/.test(p) },
  { href: "/employer/jobs/new", label: "새 공고 올리기", match: (p: string) => p === "/employer/jobs/new" },
];

/**
 * 사장님 머리글. 로고 옆 "사장님" 표시로 지금 사장님 공간에 있다는 걸 늘 보이고,
 * 오른쪽 "구직자 화면으로"로 언제든 돌아간다(주소가 곧 모드라 따로 기억할 상태가 없다).
 * 휴대폰은 로고 줄 아래에 메뉴를 한 줄로 둔다 - 구직자 아래 탭은 이 공간에 두지 않는다.
 */
export function EmployerHeader({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const loginHref = `/login?next=${encodeURIComponent(pathname)}`;
  const nav = (
    <>
      {NAV.map((item) => {
        const current = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "relative flex h-full items-center px-3 text-body-1 font-semibold whitespace-nowrap xl:px-4",
              current ? "text-baro-blue" : "text-slate-800",
            )}
          >
            {item.label}
            {current && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] bg-baro-blue" />}
          </Link>
        );
      })}
    </>
  );
  return (
    <header className="draft3-theme z-50 w-full border-b border-border/70 bg-white pt-[env(safe-area-inset-top)] lg:sticky lg:top-0 max-[1399px]:[zoom:calc(1/var(--screen-scale,1))]">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4.5 lg:h-20 lg:gap-6 lg:px-6 xl:px-8">
        <Link href="/employer" aria-label={`${siteConfig.name} 사장님 보드`} className="flex shrink-0 items-center gap-2">
          <Logo height={18} priority className="lg:hidden" />
          <Logo height={22} priority className="hidden lg:block" />
          <span className="rounded-md bg-baro-navy px-1.5 py-0.5 text-caption-1 font-bold text-white">사장님</span>
        </Link>

        {signedIn && (
          <nav aria-label="사장님 메뉴" className="hidden h-full items-center lg:flex">
            {nav}
          </nav>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
          <div className="hidden lg:block">
            <ScreenScaleControl compact />
          </div>
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-body-2 font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-50 hover:text-slate-900 sm:px-3 lg:h-11"
          >
            <ArrowLeftRight aria-hidden className="size-4" />
            {/* 휴대폰은 로고 · 로그인 단추와 한 줄이라 짧게 */}
            <span className="sm:hidden">구직자 화면</span>
            <span className="hidden sm:inline">구직자 화면으로</span>
          </Link>
          {signedIn ? (
            <form action={signOutAction} className="hidden lg:inline-flex">
              <button type="submit" className="h-11 cursor-pointer rounded-full px-3 text-body-2 font-semibold text-slate-500 hover:text-slate-900">
                로그아웃
              </button>
            </form>
          ) : (
            /* 휴대폰은 한 줄에 안 들어가 뺀다 - 로그아웃 상태로 열리는 곳은 첫 화면뿐이고, 거기 본문에 큰 로그인 단추가 있다. */
            <Link
              href={loginHref}
              className="hidden h-11 items-center rounded-full bg-baro-navy px-5 text-body-2 font-semibold whitespace-nowrap text-white lg:inline-flex"
            >
              로그인
            </Link>
          )}
        </div>
      </div>
      {signedIn && (
        <nav aria-label="사장님 메뉴" className="flex h-12 items-stretch overflow-x-auto border-t border-border/70 px-2 lg:hidden">
          {nav}
          {/* 휴대폰은 로고 줄이 빠듯해 로그아웃을 메뉴 줄 끝에 둔다(넓은 화면은 로고 줄 오른쪽). */}
          <form action={signOutAction} className="ml-auto flex items-center">
            <button type="submit" className="h-10 cursor-pointer px-3 text-body-2 font-semibold whitespace-nowrap text-slate-500">
              로그아웃
            </button>
          </form>
        </nav>
      )}
    </header>
  );
}
