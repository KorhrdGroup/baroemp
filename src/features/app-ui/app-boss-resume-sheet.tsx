"use client";

import type { ReactNode } from "react";
import { UserRound, X } from "lucide-react";
import type { BossApplicantDetail } from "@/lib/employer/app-view";
import { AppSheet } from "./app-sheet";

/*
  지원자 이력서 보기(확정안 boss.tsx ResumeSheet, 12/10). 구직자 쪽 이력서 미리보기와 같은 종이 모양, 화면 전체 판.
  내용은 지원할 때 받은 이력서 사본(openApplicantAction → toApplicantDetail). 사진 · 성별은 사본에 없어 사진 칸은 빈 자리.
  시안과 다른 점: "가능(언제)" 대신 이메일, 학력 · 교육 · 기타(수상 · 활동 등)가 있으면 덧붙인다(지원자가 보낸 것을 빠뜨리지 않게).
*/
export function BossResumeSheet({ detail: d, jobTitle, onClose }: { detail: BossApplicantDetail; jobTitle: string; onClose: () => void }) {
  const block = (name: string, children: ReactNode) => (
    <section className="mt-10 [html[data-ah-big]_&]:mt-7">
      <h3 className="border-b border-slate-300 pb-2 text-body-1 font-bold text-slate-900">{name}</h3>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  );
  return (
    <AppSheet page label={`${d.name} 이력서`} onClose={onClose}>
      {(close) => (
        <>
          <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
            <h2 className="min-w-0 truncate text-body-1 font-semibold text-slate-900 [html[data-ah-big]_&]:break-keep [html[data-ah-big]_&]:whitespace-normal">{d.name} 이력서</h2>
            <button type="button" aria-label="닫기" onClick={close} className="flex size-12 shrink-0 items-center justify-center text-slate-800">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto bg-baro-field px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <p className="mb-3 px-1 text-body-2 break-keep text-slate-600">
              <b className="font-semibold text-slate-800">{jobTitle}</b> 공고에 {d.appliedText} 지원했어요.
            </p>
            <article className="rounded-lg bg-white px-5 py-8 shadow-[0_2px_12px_rgba(15,23,42,0.08)] [html[data-ah-big]_&]:py-6">
              <p className="text-center text-title-3 font-bold tracking-[0.3em] text-slate-900">이력서</p>
              <div className="mt-7 flex gap-3.5 [html[data-ah-big]_&]:mt-5">
                <span className="flex h-22 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 text-slate-400">
                  <UserRound className="size-8" aria-hidden />
                  <span className="text-caption-1">사진</span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-title-3 font-bold text-slate-900">{d.name}</p>
                  <p className="mt-0.5 text-body-3 text-slate-700">
                    {d.age !== undefined && <>만 {d.age}세</>}
                    {d.want && (
                      <span className="block">
                        희망 <b className="font-semibold text-slate-900">{d.want}</b>
                      </span>
                    )}
                  </p>
                  <dl className="mt-2 grid grid-cols-[3.25rem_1fr] gap-y-1 text-body-3">
                    {d.phone && (
                      <>
                        <dt className="text-slate-500">휴대폰</dt>
                        <dd className="whitespace-nowrap text-slate-900">{d.phone}</dd>
                      </>
                    )}
                    {d.addressArea && (
                      <>
                        <dt className="text-slate-500">사는 곳</dt>
                        <dd className="text-slate-900">{d.addressArea}</dd>
                      </>
                    )}
                    {d.email && (
                      <>
                        <dt className="text-slate-500">이메일</dt>
                        <dd className="break-all text-slate-900">{d.email}</dd>
                      </>
                    )}
                  </dl>
                </div>
              </div>
              {d.purged ? (
                <p className="mt-10 text-body-2 break-keep text-slate-600">보관 기간이 지나 이력서가 지워졌어요.</p>
              ) : (
                <>
                  {d.intro && block("한 줄 소개", <p className="text-body-2 break-keep whitespace-pre-line text-slate-900">{d.intro}</p>)}
                  {!d.careerHidden &&
                    block(
                      "경력",
                      d.careers.length ? (
                        d.careers.map((c) => (
                          <div key={c.key}>
                            <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <span className="text-body-1 font-semibold text-slate-900">{c.company}</span>
                              {c.period && <span className="shrink-0 text-body-3 text-slate-600">{c.period}</span>}
                            </p>
                            {c.role && <p className="text-body-2 text-slate-700">{c.role}</p>}
                            {c.work && <p className="mt-1 text-body-2 break-keep whitespace-pre-line text-slate-800">{c.work}</p>}
                          </div>
                        ))
                      ) : (
                        <p className="text-body-2 text-slate-600">경력 없음</p>
                      ),
                    )}
                  {block(
                    "보유 자격",
                    d.licenses.length ? (
                      d.licenses.map((l) => (
                        <p key={l.key} className="flex justify-between gap-2 text-body-2">
                          <span className="font-medium text-slate-900">{l.name}</span>
                          {l.org && <span className="text-right text-slate-600">{l.org}</span>}
                        </p>
                      ))
                    ) : (
                      <p className="text-body-2 text-slate-600">아직 없어요</p>
                    ),
                  )}
                  {d.skills.length > 0 &&
                    block(
                      "잘하는 것",
                      <p className="flex flex-wrap gap-1.5">
                        {d.skills.map((k, i) => (
                          <span key={`${i}-${k}`} className="rounded-full bg-slate-100 px-3 py-1 text-body-3 font-medium text-slate-800">
                            {k}
                          </span>
                        ))}
                      </p>,
                    )}
                  {d.educations.length > 0 &&
                    block(
                      "학력",
                      d.educations.map((e) => (
                        <p key={e.key} className="text-body-2 break-keep text-slate-800">
                          {e.text}
                        </p>
                      )),
                    )}
                  {d.trainings.length > 0 &&
                    block(
                      "교육",
                      d.trainings.map((t) => (
                        <p key={t.key} className="text-body-2 break-keep text-slate-800">
                          {t.text}
                        </p>
                      )),
                    )}
                  {d.extras.length > 0 &&
                    block(
                      "그 밖에",
                      d.extras.map((x) => (
                        <div key={x.key}>
                          <p className="text-body-2 font-semibold text-slate-900">{x.title}</p>
                          {x.text && <p className="mt-0.5 text-body-2 break-keep whitespace-pre-line text-slate-700">{x.text}</p>}
                        </div>
                      )),
                    )}
                  {d.takenDate && (
                    <p className="mt-10 border-t border-slate-100 pt-5 text-body-3 break-keep text-slate-500">
                      {d.takenDate} 지원할 때의 이력서예요. 공고 마감 6개월 뒤 지워져요.
                    </p>
                  )}
                </>
              )}
            </article>
          </div>
        </>
      )}
    </AppSheet>
  );
}
