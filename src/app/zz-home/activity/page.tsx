import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ACTIVITY_COUNT, RECENT } from "../activity";

/** 홈의 구직활동을 누르면 열리는 화면. 포인트는 홈에서 잔액만 보여 주므로 여기 없다. */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const home = from === "b" || from === "c" || from === "final" ? from : "a";
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-white pt-[env(safe-area-inset-top)]">
      <header className="flex h-16 items-center pr-5 pl-2">
        <Link href={`/zz-home/${home}`} className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
          <ChevronLeft className="size-6" aria-hidden />
          홈으로
        </Link>
      </header>
      <div className="px-5 pt-7 pb-10">
        <p className="text-body-1 text-slate-700">최근 7일 구직활동</p>
        <h1 className="mt-1 text-[2rem] leading-[1.3] font-bold tracking-[-0.02em] text-slate-900">{ACTIVITY_COUNT}번</h1>
        <ul className="mt-6 divide-y divide-border border-y border-border">
          {RECENT.map((r) => (
            <li key={r.when + r.title} className="py-5">
              <p className="text-body-1 font-semibold break-keep text-slate-900">{r.title}</p>
              <p className="mt-1 text-body-2 text-slate-600">{r.when}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
