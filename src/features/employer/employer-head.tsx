import Link from "next/link";
import { ChevronRight } from "lucide-react";

/**
 * 사장님 화면들의 머리: 마이페이지처럼 흰 띠 위에 위치 → 큰 제목 → 한 줄 설명, 그 아래(children)에 그 화면의 첫 판.
 * 아래 본문은 회색 바탕(page-gray)에 흰 카드로 이어진다.
 */
export function EmployerHead({
  crumbs,
  title,
  description,
  children,
}: {
  crumbs: { label: string; href?: string }[];
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-white">
      <div className="mx-auto max-w-5xl px-4.5 pt-8 pb-10 sm:pb-12 lg:px-8">
        <nav aria-label="현재 위치">
          <ol className="flex flex-wrap items-center gap-1 text-body-3 font-medium text-slate-600">
            {crumbs.map((c, i) => (
              <li key={`${c.label}-${i}`} className="flex items-center gap-1">
                {i > 0 && <ChevronRight aria-hidden className="size-3.5 text-slate-500" />}
                {c.href && i < crumbs.length - 1 ? (
                  <Link href={c.href}>{c.label}</Link>
                ) : (
                  <span aria-current={i === crumbs.length - 1 ? "page" : undefined} className={i === crumbs.length - 1 ? "text-slate-900" : undefined}>
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="mp-rise mt-3 text-title-2 font-extrabold tracking-[-0.02em] break-keep text-slate-900 sm:text-headline-3">{title}</h1>
        {description && (
          <div className="mp-rise mt-2 text-body-2 font-medium break-keep text-slate-600" style={{ ["--mp-d" as string]: "40ms" }}>
            {description}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
