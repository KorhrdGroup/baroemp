"use client";

import Link from "next/link";
import { useRef } from "react";
import { Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitSalary } from "@/lib/salary";
import type { SalaryType } from "@/types";
import { formatDistance, type JobMapJob } from "./job-map-types";
import { toneFor } from "./job-map-pins";

/*
  지도 아래 판(당근 동네지도식). 접힌 상태는 건수와 첫 공고가 살짝 보이고, 끌어 올리거나 누르면 펼쳐져 목록이 보인다.
  핀을 고르면 그 공고 한 장만 보여 준다(닫으면 다시 목록).
*/

/** 접힌 판 높이(px, 안전 여백 제외) — 지도 단추들이 이 위에 놓인다. */
export const SHEET_PEEK_PX = 148;

function deadlineLabel(iso: string | null): { text: string; urgent: boolean } {
  if (!iso) return { text: "상시", urgent: false };
  const KST = 9 * 60 * 60 * 1000;
  const today = Math.floor((Date.now() + KST) / 86400000);
  const day = Math.floor((new Date(iso).getTime() + KST) / 86400000);
  const left = day - today;
  if (left < 0) return { text: "마감", urgent: false };
  if (left === 0) return { text: "오늘 마감", urgent: true };
  return { text: `D-${left}`, urgent: left <= 7 };
}

function JobRow({ job }: { job: JobMapJob }) {
  const salary = splitSalary({ salaryType: (job.salaryType ?? undefined) as SalaryType | undefined, salaryText: job.salaryText ?? undefined });
  const distance = formatDistance(job.distanceM);
  const deadline = deadlineLabel(job.applyDeadline);
  const { color, Icon } = toneFor(job.jobCategory);
  return (
    <Link href={`/jobs/${job.id}`} className="flex gap-3 rounded-2xl bg-white px-4 py-4 active:bg-slate-50">
      <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-50" style={{ color }}>
        <Icon className="size-5" strokeWidth={2.2} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-body-2 leading-snug font-semibold break-keep text-slate-900">{job.title}</span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-body-3 font-medium text-slate-600">
          <span className="truncate">{job.companyName}</span>
          {(distance || job.regionSigungu) && (
            <>
              <span aria-hidden className="size-0.5 shrink-0 rounded-full bg-slate-400" />
              <span className="shrink-0 whitespace-nowrap">{distance ?? job.regionSigungu}</span>
            </>
          )}
        </span>
        <span className="mt-1.5 flex items-center justify-between gap-2 text-body-3">
          <span className="truncate font-semibold text-slate-900">
            {salary.typeLabel && <span className="mr-1 font-medium text-slate-600">{salary.typeLabel}</span>}
            {salary.amount}
          </span>
          <span className={cn("shrink-0 text-caption-1", deadline.urgent ? "font-semibold text-baro-danger" : "font-medium text-slate-600")}>
            {deadline.text}
          </span>
        </span>
      </span>
    </Link>
  );
}

export function JobMapSheet({
  expanded,
  onExpandedChange,
  total,
  jobs,
  loading,
  hasMore,
  onMore,
  selected,
  onCloseSelected,
  error,
}: {
  expanded: boolean;
  onExpandedChange: (v: boolean) => void;
  total: number | null;
  jobs: JobMapJob[];
  loading: boolean;
  hasMore: boolean;
  onMore: () => void;
  selected: JobMapJob | null;
  onCloseSelected: () => void;
  error: string | null;
}) {
  const startY = useRef<number | null>(null);

  // 손잡이 줄을 끌면 위로 펼치고 아래로 접는다. 그냥 누르면 바꾼다.
  const onPointerDown = (e: React.PointerEvent) => {
    startY.current = e.clientY;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (startY.current === null) return;
    const dy = e.clientY - startY.current;
    startY.current = null;
    if (dy < -24) onExpandedChange(true);
    else if (dy > 24) onExpandedChange(false);
    else onExpandedChange(!expanded);
  };

  const title = selected
    ? "고른 공고"
    : total === null
      ? "공고를 찾는 중"
      : total === 0
        ? "이 지도 안에 공고가 없어요"
        : `이 지도 안 공고 ${total.toLocaleString("ko-KR")}건`;

  return (
    <section
      aria-label="지도 안 공고 목록"
      className={cn(
        "pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl md:right-auto md:left-4 md:w-[400px] bg-baro-page shadow-[0_-4px_16px_rgba(0,0,0,0.12)] transition-[height] duration-200",
      )}
      style={{
        height: expanded ? "min(72dvh, calc(100dvh - 160px))" : `calc(${SHEET_PEEK_PX}px + env(safe-area-inset-bottom))`,
      }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={expanded ? "목록 접기" : "목록 펼치기"}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onExpandedChange(!expanded);
        }}
        className="shrink-0 cursor-grab touch-none px-5 pt-2.5 pb-3 select-none"
      >
        <span aria-hidden className="mx-auto block h-1 w-10 rounded-full bg-slate-300" />
        <p className="mt-3 flex items-center gap-2 text-body-1 font-bold text-slate-900">
          {title}
          {loading && <Loader2 className="size-4 animate-spin text-slate-500" aria-hidden />}
        </p>
      </div>

      <div className={cn("min-h-0 flex-1 px-3 pb-[env(safe-area-inset-bottom)]", expanded ? "overflow-y-auto" : "overflow-hidden")}>
        {error && <p className="px-2 py-3 text-body-3 font-medium text-baro-danger">{error}</p>}
        {selected ? (
          <div className="relative">
            <JobRow job={selected} />
            <button
              type="button"
              onClick={onCloseSelected}
              aria-label="고른 공고 닫기"
              className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full text-slate-500"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
        ) : (
          <ul className="flex flex-col gap-2 pb-4">
            {jobs.map((job) => (
              <li key={job.id}>
                <JobRow job={job} />
              </li>
            ))}
            {hasMore && expanded && (
              <li>
                <button
                  type="button"
                  onClick={onMore}
                  disabled={loading}
                  className="h-12 w-full rounded-2xl bg-white text-body-2 font-semibold text-slate-800 disabled:opacity-60"
                >
                  {loading ? "불러오는 중…" : "더 보기"}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </section>
  );
}
