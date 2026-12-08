"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, Coins, FileEdit, Home, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { askLogin, type LoginReason } from "@/features/app-ui/app-login-ask";

/**
 * 좁은 화면의 아래 탭. 앱으로 옮겼을 때의 탭 구성을 웹에서 먼저 맞춰 둔다.
 * 넓은 화면은 위쪽 메뉴가 같은 일을 하므로 띄우지 않는다 - PC 에서까지 아래 탭이 보이면
 * 휴대폰 화면을 옮겨 놓은 것처럼 읽힌다.
 */
const TABS: { label: string; href: string; icon: typeof Home; login?: LoginReason }[] = [
  { label: "홈", href: "/", icon: Home },
  { label: "일자리", href: "/jobs", icon: Briefcase },
  { label: "지원금", href: "/benefits", icon: Coins },
  // login: 앱 손님이 누르면 로그인 화면으로 넘기지 않고 그 자리에서 로그인 시트(askLogin)를 띄운다(확정안 guest.tsx). 웹은 그대로 링크
  { label: "이력서", href: "/resume", icon: FileEdit, login: "resume" },
  { label: "마이", href: "/mypage", icon: User, login: "my" },
];

/** "홈"은 시안 안에서는 그 시안 첫 화면(/draft · /draft2 · /draft3)으로, 세부 화면에서는 누리집 첫 화면(/)으로 간다. */
function homeHref(pathname: string): string {
  if (pathname === "/draft3" || pathname.startsWith("/draft3/")) return "/draft3";
  if (pathname === "/draft2" || pathname.startsWith("/draft2/")) return "/draft2";
  if (pathname === "/draft" || pathname.startsWith("/draft/")) return "/draft";
  return "/";
}

/** 맨 위로(움직임 줄이기 설정이면 바로). */
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/**
 * app = 앱(확정안 parts.tsx TabBar, 12/8): 탭 높이 72px · 이름 글자 한 단계 크게. 보고 있는 탭을 다시 누르면
 * 내려가 있을 땐 맨 위로 부드럽게(당근 · 인스타처럼), 맨 위에선 원래대로 그 탭 첫 화면으로. 웹은 그대로.
 */
export function BottomTabBar({ app = false }: { app?: boolean }) {
  const pathname = usePathname();
  const tabs = TABS.map((t) => (t.label === "홈" ? { ...t, href: homeHref(pathname) } : t));
  return (
    <nav
      aria-label="주요 메뉴"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {tabs.map(({ label, href, icon: Icon, login }) => {
          const current = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                onClick={
                  !app
                    ? undefined
                    : (e) => {
                        // 앱 손님: 마이 · 이력서는 로그인 시트(회원이면 askLogin 이 false 라 그대로 넘어간다)
                        // 로그인하면 그 탭 화면으로("로그인하고 내 정보를 보세요", 12/8 리뷰)
                        if (login && askLogin(login, href)) {
                          e.preventDefault();
                          return;
                        }
                        // 맨 위로는 그 탭 첫 화면에서만. 하위 화면(/mypage/points 등)에서 누르면 탭 첫 화면으로 간다(12/8 리뷰)
                        // /mypage?view=web(웹 마이 임시 길)에서는 앱 마이로 돌아가게 맨 위로 대신 이동
                        if (pathname !== href || window.scrollY <= 0 || location.search.includes("view=web")) return;
                        e.preventDefault();
                        scrollToTop();
                      }
                }
                className={cn(
                  "flex flex-col items-center justify-center gap-1",
                  app ? "h-[4.5rem] text-body-3" : "h-16 text-caption-1",
                  current ? "font-semibold text-brand-blue-600" : "font-medium text-slate-600",
                )}
              >
                <Icon className="size-6" strokeWidth={current ? 2.2 : 1.8} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
