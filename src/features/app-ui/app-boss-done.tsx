import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MapCategoryIcon } from "./app-job-map-parts";
import { BossScreen } from "./app-boss-parts";

/*
  공고 올린 뒤 · 고친 뒤 완료 화면(확정안 boss.tsx Posted, 12/10): 잘 올라갔는지 알리고 구직자에게 보이는 카드를 미리 보여 준다.
  값은 (site)/employer/jobs/[id]/done/page.tsx 가 방금 저장한 공고로 만든다.
  시안과 다른 점: 게시 전 거르기에서 확인 대기로 걸렸으면 "확인한 뒤 게시돼요(보통 하루 안)"로 알린다.
*/

export interface BossDoneView {
  edited: boolean;
  /** 확인 대기(관리자 확인 뒤 게시) */
  pending: boolean;
  job: {
    id: string;
    categoryKey: string;
    categoryLabel: string;
    title: string;
    payText: string;
    tags: string[];
    deadlineText: string;
  };
}

export function AppBossDone({ view }: { view: BossDoneView }) {
  const { edited, pending, job } = view;
  const title = pending ? "공고를 저장했어요" : edited ? "고친 내용을 저장했어요" : "공고를 올렸어요!";
  const desc = pending
    ? "확인이 필요한 말이 있어 관리자가 확인한 뒤 게시돼요(보통 하루 안)."
    : edited
      ? "구직자에게도 바로 바뀐 내용으로 보여요."
      : "지원자가 생기면 알림으로 바로 알려 드려요.";
  return (
    <BossScreen white>
      <div className="flex-1 px-5 pt-10 pb-6">
        <div className="flex flex-col items-center text-center">
          <span aria-hidden className="ah-grow relative block size-36">
            <Image src="/app-home/duck3d-4.png" alt="" width={384} height={384} priority className="absolute inset-0 size-full" />
          </span>
          <h1 className="mt-4 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">{title}</h1>
          <p className="mt-2 text-body-1 break-keep text-slate-600">{desc}</p>
        </div>
        <section className="mt-8 [html[data-ah-big]_&]:mt-6">
          <p className="px-1 text-body-2 font-semibold text-slate-700">구직자에게 이렇게 보여요</p>
          <div className="mt-2 rounded-card border border-slate-200 bg-white p-5 shadow-[0_4px_16px_rgba(15,23,42,0.06)]">
            <div className="flex items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                <MapCategoryIcon id={job.categoryKey} className="size-8" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-3 font-medium text-slate-600">{job.categoryLabel}</span>
                <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">{job.title}</span>
              </span>
            </div>
            {job.payText && <p className="mt-3 text-title-3 font-bold text-slate-900">{job.payText}</p>}
            {job.tags.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {job.tags.map((t) => (
                  <li key={t} className="rounded-full bg-baro-field px-3 py-1 text-body-3 font-medium text-slate-700">
                    {t}
                  </li>
                ))}
              </ul>
            )}
            {job.deadlineText && <p className="mt-3 text-body-2 text-slate-600">{job.deadlineText}까지 지원받아요</p>}
          </div>
          {/* 확정안 12/9: 구직자 상세(바로 지원하기)를 그대로 열어 본다. 확인 대기 공고는 아직 구직자에게 안 보여 두지 않는다 */}
          {!pending && (
            <Link href={`/jobs/${job.id}`} className="mt-3 flex h-12 items-center justify-center gap-1 text-body-2 font-semibold text-baro-blue">
              구직자 화면으로 열어 보기
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          )}
        </section>
      </div>
      <div className="sticky bottom-0 space-y-1 border-t border-slate-100 bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.05)]">
        <Link href="/employer/jobs" className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          공고 관리로 가기
        </Link>
        {!edited && (
          <Link href="/employer/jobs/new" className="flex h-13 items-center justify-center rounded-xl text-body-1 font-semibold text-slate-700">
            공고 하나 더 올리기
          </Link>
        )}
      </div>
    </BossScreen>
  );
}
