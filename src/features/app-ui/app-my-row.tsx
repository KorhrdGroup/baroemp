import type { ComponentType } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

/*
  앱 마이 "내 계정" 한 줄(확정안 my.tsx LinkRow). 서버 화면(app-my.tsx)과 로그아웃 줄(app-my-parts.tsx, 브라우저)이 같은 모양을 쓴다.
  "use client" 를 붙이지 않아 부르는 쪽 환경에서 그려진다(아이콘 컴포넌트를 서버 → 브라우저로 넘기지 않게).
*/

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export const MY_ROW_CLASS = "flex min-h-16 w-full items-center gap-4 px-5 py-3 text-left";

/** 줄 안: 아이콘 · 제목 · (값) · ›. 값은 모자라면 제목 아래로 내려간다(큰 글자에서 잘리지 않게) */
export function MyRowBody({ icon: Icon, title, value }: { icon: Icon; title: string; value?: string }) {
  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="text-body-1 font-semibold whitespace-nowrap text-slate-900">{title}</span>
        {value && <span className="text-body-2 whitespace-nowrap text-slate-600">{value}</span>}
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </>
  );
}

export function MyLinkRow({ href, icon, title, value }: { href: string; icon: Icon; title: string; value?: string }) {
  return (
    <li>
      <Link href={href} className={MY_ROW_CLASS}>
        <MyRowBody icon={icon} title={title} value={value} />
      </Link>
    </li>
  );
}
