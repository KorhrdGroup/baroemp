"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DEADLINE_CHIPS, isLiveState, monthDayLabel, ymdAfterDays, type BossJobCard } from "@/lib/employer/app-view";
import { DEADLINE_MAX_DAYS } from "@/lib/employer/constants";
import { AppSheet } from "./app-sheet";
import { BOSS_INPUT, BossConfirm, BossEmpty, BossHead, BossScreen, bossChip } from "./app-boss-parts";

/*
  앱 공고 관리 탭(확정안 boss.tsx JobsTab, 12/10). 게시 중 / 마감 알약으로 나눠 보고, 카드마다 지원자 보기 · 구직자 화면 · 고치기 · 마감하기(한 번 더 묻기) · 다시 올리기.
  값은 (site)/employer/jobs/page.tsx 가 넘기고, 마감 · 다시 올리기는 넘겨받은 액션(closeAction · reopenAction, 웹 보드와 같은 것)으로 한다.
  시안과 다른 점(운영 규칙):
  - 확인 대기(게시 전 거르기) 공고는 "게시 중" 묶음에 "확인 중이에요(보통 하루 안)" 꼬리표, 신고 · 관리자 숨김은 "마감" 묶음에 "숨김 · 관리자 확인 중" 꼬리표.
  - 다시 올리기는 새 마감일이 있어야 해서 마감 칩 시트(1주 · 2주 · 한 달 · 날짜 고르기)를 연다.
  - 마감 · 숨김 공고는 고칠 수 없어(웹과 같은 서버 규칙) 고치기 단추를 두지 않는다. 숨김 공고는 다시 올리기도 없다.
*/

type Result = { error?: string };

const TAG: Partial<Record<BossJobCard["state"], { label: string; tone: string }>> = {
  pending: { label: "확인 중이에요(보통 하루 안)", tone: "bg-amber-50 text-amber-800" },
  hidden: { label: "숨김 · 관리자 확인 중", tone: "bg-amber-50 text-amber-800" },
};

export function AppBossJobs({
  jobs,
  closeAction,
  reopenAction,
}: {
  jobs: BossJobCard[];
  closeAction: (jobId: string) => Promise<Result>;
  reopenAction: (jobId: string, deadline: string) => Promise<Result>;
}) {
  const router = useRouter();
  const [show, setShow] = useState<"open" | "closed">("open");
  const [asking, setAsking] = useState<string | null>(null);
  const [reopening, setReopening] = useState<BossJobCard | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const inTab = (j: BossJobCard, k: "open" | "closed") => (k === "open" ? isLiveState(j.state) : !isLiveState(j.state));
  const list = jobs.filter((j) => inTab(j, show));

  const close = (id: string) =>
    start(async () => {
      const r = await closeAction(id);
      setErrors((e) => ({ ...e, [id]: r.error ?? "" }));
      if (!r.error) {
        setAsking(null);
        router.refresh();
      }
    });

  return (
    <BossScreen>
      <BossHead
        title="공고 관리"
        right={
          <Link href="/employer/jobs/new" className="flex h-12 items-center gap-1 px-3 text-body-1 font-semibold text-slate-900">
            <Plus className="size-5" aria-hidden />새 공고
          </Link>
        }
      />
      <div className="flex gap-2 px-5 pb-4">
        {(["open", "closed"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={show === k}
            onClick={() => setShow(k)}
            className={cn("h-11 rounded-full px-5 text-body-2 font-semibold", show === k ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-700")}
          >
            {k === "open" ? "게시 중" : "마감"} {jobs.filter((j) => inTab(j, k)).length}
          </button>
        ))}
      </div>
      {list.length ? (
        <ul className="space-y-4 px-5 pb-8">
          {list.map((j) => {
            const live = isLiveState(j.state);
            const tag = TAG[j.state];
            return (
              <li key={j.id} className="rounded-card bg-white p-6">
                {tag && <span className={cn("mb-2 inline-flex rounded-full px-2.5 py-1 text-body-3 font-semibold", tag.tone)}>{tag.label}</span>}
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-title-3 font-bold break-keep text-slate-900">{j.title}</p>
                  {j.newCount > 0 && <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-body-3 font-semibold text-baro-blue">새 지원 {j.newCount}</span>}
                </div>
                <dl className="mt-4 space-y-1.5 text-body-2 break-keep">
                  {[
                    ["직종", j.categoryLabel],
                    ["급여", j.payText],
                    ["근무", j.workText],
                    ["마감", j.deadlineText],
                  ]
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k} className="flex gap-3">
                        <dt className="w-9 shrink-0 text-slate-500">{k}</dt>
                        <dd className="font-medium text-slate-800">{v}</dd>
                      </div>
                    ))}
                </dl>
                <Link
                  href={`/employer/applicants?job=${j.id}`}
                  className="mt-5 flex h-13 items-center justify-between rounded-xl bg-baro-field px-4 text-body-1 font-semibold text-slate-900"
                >
                  지원자 {j.applicantCount}명 보기
                  <ChevronRight className="size-5 text-slate-400" aria-hidden />
                </Link>
                {j.state !== "hidden" && (
                  <Link href={`/jobs/${j.id}`} className="mt-1 flex h-11 items-center justify-center gap-1 text-body-2 font-medium text-slate-600">
                    구직자에게 보이는 화면
                    <ChevronRight className="size-4 text-slate-400" aria-hidden />
                  </Link>
                )}
                {asking === j.id ? (
                  <div className="mt-2">
                    <BossConfirm
                      title="이 공고를 마감할까요? 마감하면 더 이상 지원을 받지 않아요."
                      confirmLabel={busy ? "마감하는 중…" : "마감하기"}
                      busy={busy}
                      onCancel={() => setAsking(null)}
                      onConfirm={() => close(j.id)}
                    />
                  </div>
                ) : live ? (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Link
                      href={`/employer/jobs/${j.id}/edit`}
                      className="flex h-12 items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
                    >
                      고치기
                    </Link>
                    <button
                      type="button"
                      onClick={() => setAsking(j.id)}
                      className="h-12 rounded-xl border border-slate-300 text-body-1 font-medium text-rose-600"
                    >
                      마감하기
                    </button>
                  </div>
                ) : j.state === "closed" && j.canReopen ? (
                  <button
                    type="button"
                    onClick={() => setReopening(j)}
                    className="mt-2 h-12 w-full rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
                  >
                    다시 올리기
                  </button>
                ) : (
                  <p className="mt-2 rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-600">
                    관리자가 확인하는 동안 구직자에게 보이지 않아요. 문의: 고객센터 02-2135-6513
                  </p>
                )}
                {errors[j.id] && (
                  <p role="alert" className="mt-2 text-body-2 font-semibold break-keep text-rose-600">
                    {errors[j.id]}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <BossEmpty
          title={show === "open" ? "게시 중인 공고가 없어요" : "마감한 공고가 없어요"}
          desc={show === "open" ? "새 공고를 올려 보세요." : "마감한 공고는 여기 모여요."}
          action={
            show === "open" && (
              <Link href="/employer/jobs/new" className="mt-5 flex h-12 items-center rounded-xl bg-baro-blue px-6 text-body-1 font-semibold text-white">
                공고 올리기
              </Link>
            )
          }
        />
      )}
      {reopening && (
        <ReopenSheet
          job={reopening}
          reopenAction={reopenAction}
          onDone={() => {
            setShow("open");
            router.refresh();
          }}
          onClose={() => setReopening(null)}
        />
      )}
    </BossScreen>
  );
}

/** 다시 올리기: 새 마감일을 칩(1주 · 2주 · 한 달) 또는 날짜로 고른다(공고 올리기 3단계와 같은 칩) */
function ReopenSheet({
  job,
  reopenAction,
  onDone,
  onClose,
}: {
  job: BossJobCard;
  reopenAction: (jobId: string, deadline: string) => Promise<Result>;
  onDone: () => void;
  onClose: () => void;
}) {
  const [now] = useState(() => new Date());
  const [deadline, setDeadline] = useState(() => ymdAfterDays(now, DEADLINE_CHIPS[2].days));
  const [pickDate, setPickDate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <AppSheet label="다시 올리기" onClose={onClose} locked={busy} className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-title-3 font-semibold text-slate-900">언제까지 지원받을까요?</h2>
              <p className="mt-1 text-body-2 break-keep text-slate-600">{job.title}</p>
            </div>
            <button type="button" aria-label="닫기" onClick={close} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {DEADLINE_CHIPS.map((d) => {
              const v = ymdAfterDays(now, d.days);
              const on = !pickDate && deadline === v;
              return (
                <button
                  key={d.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setPickDate(false);
                    setDeadline(v);
                  }}
                  className={bossChip(on)}
                >
                  {on && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                  {d.label}
                </button>
              );
            })}
            <button type="button" aria-pressed={pickDate} onClick={() => setPickDate(true)} className={bossChip(pickDate)}>
              {pickDate && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
              날짜 고르기
            </button>
          </div>
          {pickDate && (
            <input
              type="date"
              value={deadline}
              min={ymdAfterDays(now, 0)}
              max={ymdAfterDays(now, DEADLINE_MAX_DAYS)}
              onChange={(e) => setDeadline(e.target.value)}
              aria-label="마감 날짜"
              className={cn(BOSS_INPUT, "mt-3")}
            />
          )}
          {deadline && <p className="mt-2 text-body-2 font-medium text-slate-700">{monthDayLabel(deadline)}까지 지원을 받아요.</p>}
          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold break-keep text-rose-700">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={busy || !deadline}
            aria-busy={busy}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await reopenAction(job.id, deadline);
                if (r.error) {
                  setError(r.error);
                  return;
                }
                onDone();
                close();
              })
            }
            className="mt-6 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            {busy ? "올리는 중…" : "다시 올리기"}
          </button>
        </>
      )}
    </AppSheet>
  );
}
