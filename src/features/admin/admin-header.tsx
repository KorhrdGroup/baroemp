"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { adminNavItems } from "@/lib/admin-nav";
import { signOutAction } from "@/features/auth/auth-actions";

export interface AdminHeaderUser {
  name?: string;
  email?: string;
}

/**
 * 좁은 화면(왼쪽 메뉴가 숨는 크기)에서만 보이는 얇은 줄. 메뉴 열기 버튼만 둔다.
 * 2026-12-03 사용자 지시로 넓은 화면의 위쪽 머리글(위 메뉴 · 검색 · 알림 · 상담 배정)은 없앴다.
 * 이름 · 사이트 · 로그아웃은 왼쪽 메뉴 아래로 옮겼다.
 */
export function AdminHeader({ admin }: { admin?: AdminHeaderUser }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="flex h-12 items-center justify-between border-b border-slate-200 bg-white px-3 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="메뉴 열기">
            <Menu className="size-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="flex w-72 flex-col p-0">
          <SheetHeader className="border-b border-slate-200 px-4 py-3">
            <SheetTitle className="text-left">한평생 바로취업</SheetTitle>
          </SheetHeader>
          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            {adminNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-label-1 text-slate-700 hover:bg-brand-blue-50"
                >
                  <Icon className="size-4 text-slate-400" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <AdminAccount admin={admin} />
        </SheetContent>
      </Sheet>
      <span className="text-label-1 font-bold text-slate-900">한평생 바로취업</span>
      <span className="w-9" />
    </header>
  );
}

/** 관리자 이름 · 사이트 · 로그아웃. 왼쪽 메뉴 맨 아래에 둔다. */
export function AdminAccount({ admin }: { admin?: AdminHeaderUser }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
      <span className="min-w-0 truncate text-label-1 font-medium text-slate-700">
        {admin?.name || admin?.email || "관리자"}
      </span>
      <div className="flex shrink-0 items-center gap-3">
        <Link href="/" className="text-label-2 text-slate-400 hover:text-slate-700">
          사이트
        </Link>
        <form action={signOutAction}>
          <button type="submit" className="text-label-2 text-slate-400 hover:text-red-500">
            로그아웃
          </button>
        </form>
      </div>
    </div>
  );
}
