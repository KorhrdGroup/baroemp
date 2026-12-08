"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { toggleJobBookmarkAction } from "@/features/jobs/job-actions";
import { reportJobApplicationAction } from "@/features/jobs/job-application-actions";
import { JOB_BOOKMARK_SYNC_EVENT } from "@/features/jobs/job-bookmark-button";
import { announcePoints } from "@/features/points/points-toast";
import {
  APP_APPLY_STAGE_LABELS,
  APP_APPLY_STAGES,
  directStatusLabel,
  MY_JOBS_TABS,
  RECENT_VIEW_DAYS,
  RECENT_VIEW_LIST_LIMIT,
  type MyJobsTab,
  type SelfApplyStage,
} from "@/lib/app-shell/my-jobs-view";
import { cn } from "@/lib/utils";
import type { AppMyJobs, MyAppliedCard, MyJobCard } from "@/services/app-my.service";
import { AppArt, type AppArtName } from "./app-art";
import { AppScreenHeader } from "./app-screen-header";

/*
  앱 찜 · 지원 · 최근 본 공고(확정안 my.tsx MyJobs, 12/8 3차). (site)/mypage/jobs/page.tsx 가 앱 요청일 때만 그린다.
  세 탭 목록은 서버가 한 번에 읽어 넘기고(services/app-my.service loadAppMyJobs — 앱 마이 세 칸 수와 같은 읽기 · 같은 거르기),
  탭은 이 화면 안에서 바꾼다(주소 ?tab= 도 바꿔 둬 뒤로 왔을 때 그 탭).
  - 찜: 별을 누르면 찜 취소(홈 별과 같은 toggleJobBookmarkAction + JOB_BOOKMARK_SYNC_EVENT). 목록에서 빠지고, 실패하면 되돌린다
  - 지원: 회원이 표시한 지원은 세 칸(지원했어요 · 면접 봤어요 · 합격했어요)으로 바로 바꾼다(웹 마이와 같은 reportJobApplicationAction, 표시 취소는 공고 상세에서만).
    사장님 보드 직접 지원은 사장님이 정한 상태만 보인다(회원이 못 바꿈 — 웹 마이와 같다)
  - 최근 본: 최근 RECENT_VIEW_DAYS 일 동안 상세를 연 공고, 최근 본 순
*/

const EMPTY: Record<MyJobsTab, { art: AppArtName; title: string; body: string }> = {
  saved: { art: "star", title: "아직 찜한 공고가 없어요", body: "마음에 드는 공고에서 별을 누르면 여기에 모여요." },
  applied: { art: "send", title: "아직 지원한 공고가 없어요", body: "공고 화면에서 지원하면 여기에서 면접 · 합격 소식까지 적어 둘 수 있어요." },
  viewed: { art: "clock", title: "아직 본 공고가 없어요", body: "공고를 열어 보면 최근 본 순서로 여기에 남아요." },
};

export function AppMyJobs({ lists, tab: first }: { lists: AppMyJobs; tab: MyJobsTab }) {
  const [tab, setTab] = useState<MyJobsTab>(first);
  const router = useRouter();
  const unsaved = useUnsaved();
  const saved = lists.saved?.filter((j) => !unsaved.removed.has(j.id)) ?? null;
  const byTab: Record<MyJobsTab, MyJobCard[] | null> = { saved, applied: lists.applied, viewed: lists.viewed };
  const list = byTab[tab];

  const choose = (id: MyJobsTab) => {
    setTab(id);
    // 공고를 열었다가 뒤로 와도 보던 탭이 열리게 라우터 기록까지 바꾼다.
    // history.replaceState 만 하면 주소만 바뀌고 Next 가 기억한 화면은 처음 탭 그대로라, 뒤로 오면 다른 탭이 열렸다(12/8 리뷰)
    router.replace(`?tab=${id}`, { scroll: false });
  };

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader label="마이" white>
        {/* 탭은 글자 너비만큼은 늘 차지하고(큰 글자에서 "최근 본 공고 1"이 두 줄로 깨지지 않게), 모자라면 옆으로 민다 */}
        <div role="tablist" aria-label="내 공고" className="scrollbar-hidden flex overflow-x-auto border-b border-border px-2">
          {MY_JOBS_TABS.map((t) => {
            const on = t.id === tab;
            const count = byTab[t.id]?.length ?? 0;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`my-jobs-tab-${t.id}`}
                aria-selected={on}
                aria-controls="my-jobs-panel"
                onClick={() => choose(t.id)}
                className={cn("relative h-13 flex-[1_0_auto] px-2 text-body-1 whitespace-nowrap", on ? "font-semibold text-slate-900" : "font-medium text-slate-600")}
              >
                {t.label} {count > 0 && <span className={on ? "text-slate-900" : "text-slate-500"}>{count}</span>}
                {on && <span aria-hidden className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-slate-900" />}
              </button>
            );
          })}
        </div>
      </AppScreenHeader>

      <div key={tab} id="my-jobs-panel" role="tabpanel" aria-labelledby={`my-jobs-tab-${tab}`} className="ah-swap px-5 pt-4 pb-10">
        {list === null ? (
          <p className="mt-10 text-center text-body-2 break-keep text-slate-600">목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        ) : list.length === 0 ? (
          <div className="mt-10 flex flex-col items-center text-center">
            {/* 3D 그림: 마이의 찜 · 지원 · 최근 본 칸 그림과 같은 것 */}
            <AppArt name={EMPTY[tab].art} className="size-20" />
            <p className="mt-3 text-title-3 font-semibold text-slate-900">{EMPTY[tab].title}</p>
            <p className="mt-1.5 max-w-72 text-body-2 break-keep text-slate-700">{EMPTY[tab].body}</p>
            <Link href="/jobs" className="mt-6 flex h-13 items-center rounded-xl bg-baro-blue px-6 text-body-1 font-semibold text-white">
              공고 둘러보기
            </Link>
          </div>
        ) : (
          <>
            <ul className="space-y-3">
              {list.map((j) => (
                <li key={j.id} className="rounded-card bg-white p-5">
                  <div className="flex items-start gap-2">
                    {j.hidden ? (
                      // 숨긴 공고(신고 · 관리자)는 열어도 볼 수 없어 링크 없이(웹 마이와 같다)
                      <div className="min-w-0 flex-1">
                        <CardBody job={j} />
                      </div>
                    ) : (
                      <Link href={`/jobs/${j.id}`} className="min-w-0 flex-1">
                        <CardBody job={j} />
                      </Link>
                    )}
                    {tab === "saved" && (
                      <button
                        type="button"
                        onClick={() => unsaved.remove(j.id)}
                        aria-label="찜 취소"
                        className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center"
                      >
                        <Star className="size-6 fill-baro-blue text-baro-blue" aria-hidden />
                      </button>
                    )}
                  </div>
                  {tab === "applied" && <AppliedStage job={j as MyAppliedCard} />}
                </li>
              ))}
            </ul>
            {tab === "viewed" && (
              <p className="mt-4 px-1 text-body-3 break-keep text-slate-500">
                최근 {RECENT_VIEW_DAYS}일 동안 본 공고를 {RECENT_VIEW_LIST_LIMIT}개까지 보여 드려요.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** 카드 안: 회사 · 동네 / 제목 / 급여 · 마감(7일 안이면 마감만 빨강) */
function CardBody({ job }: { job: MyJobCard }) {
  if (job.hidden) {
    return (
      <>
        <p className="truncate text-body-2 text-slate-600">{job.company}</p>
        <p className="mt-1 text-body-1 font-semibold text-slate-500">숨겨진 공고</p>
      </>
    );
  }
  return (
    <>
      <p className="truncate text-body-2 text-slate-600">
        {job.company}
        {job.place && ` · ${job.place}`}
      </p>
      <p className="mt-1 line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</p>
      <p className="mt-2 text-body-2 text-slate-700">
        {job.salaryType && `${job.salaryType} `}
        <span className="font-semibold text-slate-900">{job.salary}</span> · <span className={cn(job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</span>
      </p>
    </>
  );
}

/**
 * 이번 방문에서 찜을 끈 공고. 별을 누르면 바로 목록에서 빼고 저장한다(실패하면 다시 넣는다).
 * 홈 · 공고 상세의 별과 같은 알림(JOB_BOOKMARK_SYNC_EVENT)을 보내고 받아, 다른 화면에서 바꾼 것도 맞춘다.
 */
function useUnsaved() {
  const router = useRouter();
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const pending = useRef(new Set<string>());

  useEffect(() => {
    const onSync = (e: Event) => {
      const { jobId, bookmarked } = (e as CustomEvent<{ jobId: string; bookmarked: boolean }>).detail;
      setRemoved((prev) => {
        const next = new Set(prev);
        if (bookmarked) next.delete(jobId);
        else next.add(jobId);
        return next;
      });
    };
    window.addEventListener(JOB_BOOKMARK_SYNC_EVENT, onSync);
    return () => window.removeEventListener(JOB_BOOKMARK_SYNC_EVENT, onSync);
  }, []);

  const broadcast = (jobId: string, bookmarked: boolean) =>
    window.dispatchEvent(new CustomEvent(JOB_BOOKMARK_SYNC_EVENT, { detail: { jobId, bookmarked } }));

  const remove = (jobId: string) => {
    // 저장이 끝나기 전에 또 누르면 무시한다
    if (pending.current.has(jobId)) return;
    pending.current.add(jobId);
    broadcast(jobId, false);
    toggleJobBookmarkAction({ jobId, action: "remove" })
      // 찜 액션은 화면 기억을 새로 고치지 않아, 뒤로 간 마이 수 · 다시 연 목록이 옛 값으로 보이지 않게 새로 받는다(12/8 리뷰)
      .then(() => router.refresh())
      .catch(() => broadcast(jobId, true))
      .finally(() => pending.current.delete(jobId));
  };

  return { removed, remove };
}

/** 지원 탭 카드 아래: 직접 지원이면 사장님이 정한 상태, 아니면 세 칸 단계(회원이 바꾼다) */
function AppliedStage({ job }: { job: MyAppliedCard }) {
  if (job.direct) {
    return (
      <div className="mt-4 rounded-xl bg-baro-field px-4 py-3">
        <p className="text-body-2 font-semibold text-slate-900">바로취업 지원 · {directStatusLabel(job.direct) || "접수"}</p>
        <p className="mt-0.5 text-body-3 break-keep text-slate-600">사장님이 이력서를 보거나 연락하면 여기에 표시돼요.</p>
      </div>
    );
  }
  return <StageControl jobId={job.id} stage={job.stage ?? "applied"} />;
}

/** 세 칸 단계(확정안 지원 단계 칸). 저장 · 포인트 · 실패 때 되돌리기는 웹 job-application-status-control 과 같다 */
function StageControl({ jobId, stage }: { jobId: string; stage: SelfApplyStage }) {
  const router = useRouter();
  const [status, setStatus] = useState<SelfApplyStage>(stage);
  const [pending, startTransition] = useTransition();

  const report = (next: SelfApplyStage) => {
    if (next === status) return;
    const previous = status;
    setStatus(next);
    startTransition(async () => {
      try {
        const { pointsGranted } = await reportJobApplicationAction({ jobId, status: next });
        if (pointsGranted) announcePoints(pointsGranted, "지원 기록");
        router.refresh();
      } catch {
        setStatus(previous);
      }
    });
  };

  return (
    <div role="radiogroup" aria-label="지원 단계" className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-baro-field p-1">
      {APP_APPLY_STAGES.map((s) => {
        const on = status === s;
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={pending}
            onClick={() => report(s)}
            className={cn("h-11 rounded-lg text-body-2 whitespace-nowrap", on ? "bg-white font-semibold text-slate-900 shadow-sm" : "font-medium text-slate-600")}
          >
            {APP_APPLY_STAGE_LABELS[s]}
          </button>
        );
      })}
    </div>
  );
}
