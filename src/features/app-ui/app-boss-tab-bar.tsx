"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Ellipsis, Home, Users } from "lucide-react";
import { cn } from "@/lib/utils";

/*
  앱 사장님 아래 탭(확정안 boss.tsx BossTabBar, 12/10): 홈 · 공고 관리 · 지원자 · 더보기.
  시안의 ?tab= 대신 진짜 주소(/employer · /employer/jobs · /employer/applicants · /employer/more).
  보고 있는 탭을 다시 누르면 내려가 있을 땐 맨 위로(구직자 탭과 같은 규칙). site-bottom-tabs.tsx 가 앱 + 이 네 주소일 때만 그린다.
*/
export const BOSS_TABS = [
  { href: "/employer", label: "홈", icon: Home },
  { href: "/employer/jobs", label: "공고 관리", icon: ClipboardList },
  { href: "/employer/applicants", label: "지원자", icon: Users },
  { href: "/employer/more", label: "더보기", icon: Ellipsis },
] as const;

export function isBossTabRoot(pathname: string): boolean {
  return BOSS_TABS.some((t) => t.href === pathname);
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

export function BossTabBar() {
  const pathname = usePathname();
  return (
    <nav aria-label="사장님 메뉴" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-xl">
        {BOSS_TABS.map(({ href, label, icon: Icon }) => {
          const on = pathname === href;
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                onClick={
                  on
                    ? (e) => {
                        if (window.scrollY <= 0) return;
                        e.preventDefault();
                        scrollToTop();
                      }
                    : undefined
                }
                className={cn("flex h-[4.5rem] flex-col items-center justify-center gap-1 text-body-3", on ? "font-semibold text-baro-blue" : "font-medium text-slate-600")}
              >
                <Icon className="size-6" strokeWidth={on ? 2.2 : 1.8} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
