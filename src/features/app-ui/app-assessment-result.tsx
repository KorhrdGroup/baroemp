import type { ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronRight, FileEdit, GraduationCap, Headphones, RotateCcw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { REGION_LABELS } from "@/lib/labels";
import type { AssessmentResult } from "@/types";
import { TrackedLink } from "@/features/assessment/tracked-link";
import { appAssessResult, assessJobsHref, assessJobsKeyword, withCopula, type AssessTone } from "@/lib/app-shell/assess-view";
import { AppArt } from "./app-art";
import { AssessHeader } from "./app-assessment-parts";
import { MapCategoryIcon } from "./app-job-map-parts";

/*
  앱 직업진단 결과(확정안 assessment.tsx Result, 12/9 10차). (site)/assessment/result/[sessionId]/page.tsx 가 앱 요청일 때만 그린다. 웹 결과는 그대로.
  - 머리 "← 홈" · 오른쪽 "직업진단 결과"
  - 맨 위: "지금 가장 잘 맞는 일은 ○○예요" + 결과 요약(운영 결과의 summary)
  - 지금 바로 지원할 수 있는 직업 셋: 순위 · 직종 그림 · 등급 알약 · 적합도 숫자와 막대(등급 색) · 왜 추천되었나요(둘) · 공고 보기
  - 준비하면 열리는 직업 둘: 자격 취득 시 가능 · 성향 적합도 · 필요한 자격 · 추천 과정 · "준비하러 가기"(상담 신청, about=자격 이름)
  - 이제 이렇게 해 보세요(공고 · 이력서 · 1:1 상담) · 다시 진단하기
  두 갈래 · 점수 · 공고 수는 웹 결과와 같은 값(splitRecommendationTracks · countJobsForOccupation). 클릭 기록(TrackedLink)도 웹과 같다.
  확정안에 없는 웹 칸(세부 적합도 넷 · 고려할 점 · 자격 요건 칩 · 자격 취득 과정 목록)은 앱에서 뺐다.
  교육포인트로 수강료 내기 안내는 포인트 쓰기를 옮길 때 함께(이번에는 하지 않는다).
*/

const TONE: Record<AssessTone, { pill: string; num: string; bar: string }> = {
  great: { pill: "bg-emerald-50 text-emerald-700", num: "text-emerald-700", bar: "bg-emerald-500" },
  good: { pill: "bg-blue-50 text-baro-blue", num: "text-baro-blue", bar: "bg-baro-blue" },
  fair: { pill: "bg-amber-50 text-amber-700", num: "text-amber-600", bar: "bg-amber-500" },
};

export function AppAssessmentResult({
  sessionId,
  result,
  jobCounts,
  userName,
}: {
  sessionId: string;
  result: AssessmentResult;
  jobCounts: Record<string, { total: number; highMatchCount: number }>;
  userName?: string;
}) {
  const { ready, later } = appAssessResult(result.recommendations, jobCounts);
  const regionLabel = result.extractedProfile.region ? REGION_LABELS[result.extractedProfile.region] : undefined;
  const isAnonymous = !result.userId;
  const track = { sessionId, userId: result.userId, anonymousId: result.anonymousId };
  // 맨 위에 내세울 직업: 지금 지원할 수 있는 첫째, 없으면 전체 추천 첫째(웹 result-view 의 nextOcc 와 같은 기준).
  // 바로 지원할 직업이 없으면 "지금 맞는 일"이라고 하지 않는다 — 자격이 있어야 하는 직업이다.
  const first = result.recommendations[0];
  const topReady = !!ready[0];
  const top = ready[0]
    ? { id: ready[0].occupationId, name: ready[0].name, count: ready[0].jobCount }
    : first
      ? { id: first.occupationId, name: first.occupationName, count: jobCounts[first.occupationId]?.total ?? 0 }
      : null;
  const topLine = top ? withCopula(top.name).slice(top.name.length) : "";

  return (
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AssessHeader title="직업진단 결과" />
      <div className="ah-swap space-y-4 px-5 pb-10">
        <section className="rounded-card bg-white p-6">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-body-2 font-medium text-baro-blue">{userName ? `${userName}님의 진단 결과` : "진단 결과"}</p>
              {top ? (
                <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
                  {topReady ? "지금 가장 잘 맞는 일은" : "준비하면 잘 맞는 일은"}
                  <br />
                  <span className="text-baro-blue">{top.name}</span>
                  {topLine}
                </h1>
              ) : (
                <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">맞는 직업을 찾지 못했어요</h1>
              )}
            </div>
            <span className="flex size-18 shrink-0 items-center justify-center rounded-full bg-blue-50">
              <AppArt name="assess" priority className="size-13" />
            </span>
          </div>
          <p className="mt-2 text-body-1 break-keep text-slate-700">
            {top ? result.summary || "답하신 성향과 경력을 바탕으로 골랐어요." : "답변을 조금 더 넓혀서 다시 진단해 보세요."}
          </p>
        </section>

        {ready.length > 0 && (
          <section>
            <h2 className="px-1 text-title-3 font-semibold text-slate-900">지금 바로 지원할 수 있는 직업</h2>
            <p className="mt-0.5 px-1 text-body-2 text-slate-700">현재 조건 그대로 도전할 수 있는 직업이에요.</p>
            <ul className="mt-3 space-y-3">
              {ready.map((r, k) => {
                const t = TONE[r.tone];
                return (
                  <li key={r.occupationId} id={`occupation-${r.occupationId}`} className="scroll-mt-16 rounded-card bg-white p-5">
                    <div className="flex items-center gap-3">
                      <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                        <MapCategoryIcon id={r.code ?? null} className="size-8" />
                        <span
                          className={cn(
                            "absolute -top-1.5 -left-1.5 flex size-6 items-center justify-center rounded-full text-body-3 font-bold ring-2 ring-white",
                            k === 0 ? "bg-baro-blue text-white" : "bg-slate-200 text-slate-700",
                          )}
                        >
                          {k + 1}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-body-1 font-semibold break-keep text-slate-900">{r.name}</span>
                        <span className={cn("mt-1 inline-flex rounded-full px-2.5 py-0.5 text-body-3 font-semibold", t.pill)}>{r.grade}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={cn("block text-title-2 leading-none font-extrabold", t.num)}>{r.score}</span>
                        <span className="mt-1 block text-caption-1 font-medium text-slate-600">적합도</span>
                      </span>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                      <span className={cn("ah-bar block h-full rounded-full", t.bar)} style={{ width: `${Math.max(0, Math.min(100, r.score))}%` }} />
                    </div>
                    {r.why.length > 0 && (
                      <div className="mt-4 rounded-xl bg-blue-50/70 px-4 py-3">
                        <p className="flex items-center gap-1.5 text-body-2 font-semibold text-slate-900">
                          <Sparkles className="size-4 shrink-0 text-baro-blue" aria-hidden />왜 추천되었나요
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {r.why.map((w) => (
                            <li key={w} className="flex items-start gap-2 text-body-2 break-keep text-slate-800">
                              <Check className="mt-1 size-4 shrink-0 text-baro-blue" strokeWidth={2.8} aria-hidden />
                              {w}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <TrackedLink
                      {...track}
                      kind="occupation"
                      targetId={r.occupationId}
                      href={r.jobsHref}
                      className={cn("mt-4 flex h-12 items-center justify-center gap-1 rounded-xl text-body-1 font-semibold", k === 0 ? "bg-baro-blue text-white" : "bg-slate-100 text-slate-900")}
                    >
                      {r.jobCount ? `${regionLabel ? `${regionLabel} ` : ""}공고 ${r.jobCount}건 보기` : regionLabel ? "다른 지역 공고 보기" : "채용공고 보기"}
                      <ChevronRight className="size-5" aria-hidden />
                    </TrackedLink>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {later.length > 0 && (
          <section>
            <h2 className="px-1 text-title-3 font-semibold text-slate-900">준비하면 열리는 직업</h2>
            <p className="mt-0.5 px-1 text-body-2 text-slate-700">성향은 이미 잘 맞아요. 자격만 따면 지원할 수 있어요.</p>
            {/* 12/10 피드백: 위 "지금 바로 지원할 수 있는 직업" 카드와 같은 짜임(그림 · 이름 · 알약 · 큰 숫자 · 막대 · 옅은 칸 · 단추)으로 맞추고,
                "나랑 잘 맞네, 한번 따 볼까" 싶게 성향 적합도를 크게, 따야 할 자격을 한눈에 보이게 한다 */}
            <ul className="mt-3 space-y-3">
              {later.map((r, k) => (
                <li key={r.occupationId} id={`occupation-${r.occupationId}`} className="scroll-mt-16 rounded-card bg-white p-5">
                  <div className="flex items-center gap-3">
                    <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                      <MapCategoryIcon id={r.code ?? null} className="size-8" />
                      <span className="absolute -top-1.5 -left-1.5 flex size-6 items-center justify-center rounded-full bg-amber-400 text-white ring-2 ring-white">
                        <GraduationCap className="size-3.5" strokeWidth={2.6} aria-hidden />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-1 font-semibold break-keep text-slate-900">{r.name}</span>
                      <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-body-3 font-semibold text-amber-700">자격 따면 지원 가능</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-title-2 leading-none font-extrabold text-baro-blue">{r.fit}</span>
                      <span className="mt-1 block text-caption-1 font-medium text-slate-600">성향 적합도</span>
                    </span>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                    <span className="ah-bar block h-full rounded-full bg-baro-blue" style={{ width: `${Math.max(0, Math.min(100, r.fit))}%` }} />
                  </div>
                  {(r.missing.length > 0 || r.course) && (
                    <div className="mt-4 rounded-xl bg-amber-50/70 px-4 py-3">
                      {r.missing.length > 0 && (
                        <>
                          <p className="flex items-center gap-1.5 text-body-2 font-semibold text-slate-900">
                            <GraduationCap className="size-4 shrink-0 text-amber-600" aria-hidden />이 자격만 따면 돼요
                          </p>
                          <ul className="mt-2 flex flex-wrap gap-1.5">
                            {r.missing.map((m, i) => (
                              <li key={`${i}-${m}`} className="rounded-lg bg-white px-2.5 py-1 text-body-2 font-semibold break-keep text-slate-900">
                                {m}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                      {r.course && (
                        <p className={cn("flex items-start gap-2 text-body-2 break-keep text-slate-800", r.missing.length > 0 && "mt-2.5")}>
                          <Check className="mt-1 size-4 shrink-0 text-amber-600" strokeWidth={2.8} aria-hidden />
                          <span>
                            추천 과정 <span className="font-semibold text-slate-900">{r.course.title}</span>
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                  {(() => {
                    const cls = cn(
                      "mt-4 flex h-12 items-center justify-center gap-1 rounded-xl text-body-1 font-semibold",
                      k === 0 ? "bg-baro-blue text-white" : "bg-slate-100 text-slate-900",
                    );
                    const inner = (
                      <>
                        준비하러 가기
                        <ChevronRight className="size-5" aria-hidden />
                      </>
                    );
                    return r.course ? (
                      <TrackedLink {...track} kind="content" targetId={r.course.contentId} href={r.consultHref} className={cls}>
                        {inner}
                      </TrackedLink>
                    ) : (
                      <Link href={r.consultHref} className={cls}>
                        {inner}
                      </Link>
                    );
                  })()}
                </li>
              ))}
            </ul>
          </section>
        )}

        {top && (
          <section className="rounded-card bg-white p-5">
            <h2 className="text-title-3 font-semibold text-slate-900">이제 이렇게 해 보세요</h2>
            <ul className="mt-2 divide-y divide-border">
              <li>
                <TrackedLink {...track} kind="occupation" targetId={top.id} href={assessJobsHref(top.name, top.count)} className="flex items-center gap-3 py-4">
                  <NextRowBody
                    icon={<MapCategoryIcon id={ready[0]?.code ?? null} className="size-6" />}
                    title={`${assessJobsKeyword(top.name)} 공고 보기`}
                    sub={top.count > 0 ? `${regionLabel ? `${regionLabel} ` : ""}${top.count}건` : `${regionLabel ? `${regionLabel}에는 아직 없어 ` : ""}전국에서 찾아봐요`}
                  />
                </TrackedLink>
              </li>
              <li>
                <Link href={`/resume/new?occupation=${encodeURIComponent(top.id)}&title=${encodeURIComponent(top.name)}`} className="flex items-center gap-3 py-4">
                  <NextRowBody icon={<FileEdit className="size-5 text-slate-700" aria-hidden />} title="이 직업으로 이력서 쓰기" sub="내 정보를 불러와 빠르게 시작해요" />
                </Link>
              </li>
              <li>
                <Link href="/consulting" className="flex items-center gap-3 py-4">
                  <NextRowBody icon={<Headphones className="size-5 text-slate-700" aria-hidden />} title="1:1 취업 상담 받기" sub="상담사가 같이 준비해 드려요" />
                </Link>
              </li>
            </ul>
          </section>
        )}

        {isAnonymous && (
          <section className="rounded-card bg-white p-5">
            <p className="text-body-1 font-semibold break-keep text-slate-900">회원가입하면 이 결과를 저장하고 1:1 상담을 받을 수 있어요.</p>
            <Link href="/signup" className="mt-4 flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
              회원가입하고 저장하기
            </Link>
          </section>
        )}

        <p className="px-1 text-body-3 break-keep text-slate-600">추천 결과는 취업을 약속하는 것이 아니라, 성향과 조건을 바탕으로 한 참고 정보예요.</p>

        {/* 다시 진단하기: 시작 화면은 지난 결과가 있으면 이 화면으로 오므로 진단으로 바로 */}
        <Link href="/assessment/ai" className="flex h-13 w-full items-center justify-center gap-1.5 text-body-1 font-medium text-slate-700">
          <RotateCcw className="size-5" aria-hidden />
          다시 진단하기
        </Link>
      </div>
    </div>
  );
}

function NextRowBody({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) {
  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-1 font-semibold break-keep text-slate-900">{title}</span>
        <span className="block text-body-2 break-keep text-slate-600">{sub}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
    </>
  );
}
