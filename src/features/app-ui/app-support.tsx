"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { filterGroupsByGrade, GOV24_BENEFITS_URL, supportResultHeadline, visibleSupportCount, type GradeCounts } from "@/lib/app-shell/support-view";
import { SUPPORT_ELIGIBILITY_GRADE_LABELS, type SupportAssessmentAnswers, type SupportEligibilityGrade } from "@/types";
import type { AppSupportCard } from "@/services/app-support.service";
import type { SupportMatchViewItem } from "@/features/support/support-match-view-tracker";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { trackSupportMatchViewedAction } from "@/features/support/support-actions";
import { AppArt } from "./app-art";
import { askLogin } from "./app-login-ask";
import { ProgramCard, SupportHeader, SupportSourceNote } from "./app-support-parts";
import { AppSupportQuiz } from "./app-support-quiz";

/*
  앱 지원금 탭(확정안 support.tsx SupportHome · SupportResult · SupportIntro, 12/9 8차). 웹 /benefits(SupportFlow)는 그대로.
  - 지원금 찾기를 마친 사람(회원 · 같은 기기 손님): 결과부터. "조건 바꿔서 다시 찾기"로 질문을 다시 거친다
  - 아직 안 한 사람: 소개. "지원금 찾기"로 질문. 손님은 시안대로 로그인 시트를 먼저 띄운다(12/9). ?start=1 로 온 손님도 같은 시트
  - 카드를 누르면 상세(손님도 시안대로 상세까지 본다. 상세의 "내 조건과 비교" · 찜만 로그인 시트)
  - 결과는 웹 결과 화면과 같은 계산(getAppSupportResultGroups: 웹 getSupportResultView 와 같은 매칭 · 같은 묶기, 등급 컷 그대로)
*/

export type AppSupportResultCard = AppSupportCard & { grade: SupportEligibilityGrade };

export interface AppSupportResult {
  sessionId: string;
  gradeCounts: GradeCounts;
  totalCount: number;
  /** 분야 묶음(많은 차례), 묶음 안은 점수 차례 */
  groups: { category: string; label: string; items: AppSupportResultCard[] }[];
  /** 결과 카드 노출 기록(웹 결과와 같은 SUPPORT_MATCH_VIEWED, 위 8장. 결과 세션마다 한 번) */
  tracked: SupportMatchViewItem[];
}

const GRADES: SupportEligibilityGrade[] = ["HIGH", "MEDIUM", "CHECK_REQUIRED"];

const HOW = [
  { title: "내 상황 고르기", why: "나이 · 사는 곳 · 일하는 상태를 골라요" },
  { title: "맞는 제도 찾기", why: "정부 · 지자체 지원제도 가운데 맞는 것을 찾아요" },
  { title: "신청 방법 확인", why: "받을 가능성과 신청 방법 · 서류를 알려 드려요" },
];

export function AppSupport({
  signedIn,
  name,
  totalCount,
  asOf,
  result,
  examples,
  bookmarkedIds,
  lastAnswers,
  autoStart,
}: {
  signedIn: boolean;
  /** 회원 이름(결과 머리 "김영희님이"). 손님 · 이름 없음은 빼고 쓴다 */
  name?: string;
  /** 지금 찾아볼 수 있는 지원제도 수 */
  totalCount: number;
  /** "12.09" */
  asOf: string;
  result: AppSupportResult | null;
  /** 소개 화면 "분야별 지원제도 예시" */
  examples: AppSupportCard[];
  bookmarkedIds: string[];
  /** 지난번 답(질문에 미리 골라 둔다) */
  lastAnswers: SupportAssessmentAnswers;
  /** ?start=1: 곧바로 질문(홈 · 마이의 "지원금 찾기"에서 들어온 길). 손님은 질문 대신 로그인 시트 */
  autoStart: boolean;
}) {
  const router = useRouter();
  const [quiz, setQuiz] = useState(autoStart && signedIn);
  // 계산을 마친 결과 세션. 서버가 그 결과를 다시 그려 보내면(result.sessionId 가 같아지면) 질문 화면을 닫는다
  const [doneId, setDoneId] = useState<string | null>(null);
  // 몇 초가 지나도 다시 그린 결과가 그 세션이 아니면(읽기 실패 등) 찾는 중 화면에 안내와 닫기 단추를 띄운다
  const [gaveUp, setGaveUp] = useState(false);
  // 결과가 도착하면 quiz 자체를 끈다. 켜 둔 채면 나중에 다시 그릴 때(찜 뒤 새로 고침에서 결과 읽기가 실패하는 등) 질문이 1번부터 다시 떴다(12/9 리뷰)
  if (quiz && doneId && result?.sessionId === doneId) setQuiz(false);
  const quizShown = quiz && !(doneId && result?.sessionId === doneId);
  const stalled = Boolean(doneId && gaveUp && result?.sessionId !== doneId);
  const saved = new Set(bookmarkedIds);

  /*
    ?start=1 을 주소에서 뗀다(질문을 닫거나 마친 뒤 새로 고쳐도 다시 뜨지 않게). history.replaceState 만 하면 Next 가 기억한 화면은
    ?start=1 그대로라 다른 화면에 갔다 뒤로 오면 질문이 다시 떴다 → router.replace 로 Next 에도 알린다(app-account · app-my-jobs 와 같은 방식).
    뗐으면 true(그 이동이 서버에서 새로 그려 온다).
  */
  const dropQuery = useCallback(() => {
    if (!window.location.search) return false;
    router.replace("/benefits", { scroll: false });
    return true;
  }, [router]);

  const openQuiz = () => {
    // 시안 확정안: 손님이 "지원금 찾기"를 누르면 로그인 시트(SupportIntro askLogin("support")). 로그인하면 곧바로 질문으로
    if (!signedIn) {
      askLogin("support", "/benefits?start=1");
      return;
    }
    setDoneId(null);
    setGaveUp(false);
    setQuiz(true);
  };
  const closeQuiz = useCallback(() => {
    setQuiz(false);
    // 결과를 기다리다 닫았으면 그사이 저장된 결과가 있을 수 있어 다시 읽는다
    if (!dropQuery() && doneId) router.refresh();
  }, [dropQuery, doneId, router]);
  const onDone = useCallback(
    (sessionId: string) => {
      setDoneId(sessionId);
      window.scrollTo({ top: 0 });
      if (!dropQuery()) router.refresh();
    },
    [dropQuery, router],
  );

  useEffect(() => {
    if (!doneId) return;
    const t = setTimeout(() => setGaveUp(true), 6000);
    return () => clearTimeout(t);
  }, [doneId]);

  // 손님이 ?start=1(홈 · 마이의 "지원금 찾기")로 오면 질문 대신 로그인 시트(로그인 뒤 곧바로 질문).
  // 로그인 시트 호스트가 로그인 여부를 알린 뒤(같은 그리기의 효과들이 끝난 뒤) 띄운다. 띄운 뒤 주소에서 ?start=1 을 뗀다
  useEffect(() => {
    if (!autoStart || signedIn) return;
    const t = setTimeout(() => {
      askLogin("support", "/benefits?start=1");
      dropQuery();
    }, 0);
    return () => clearTimeout(t);
  }, [autoStart, signedIn, dropQuery]);

  return (
    // ah-tight: 큰 글씨일 때 여백을 줄인다(globals.css, 확정안 support.tsx 12/8)
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      <SupportHeader title="지원금" />
      {result ? (
        <SupportResult name={name} result={result} totalCount={totalCount} asOf={asOf} saved={saved} onRestart={openQuiz} />
      ) : (
        <SupportIntro totalCount={totalCount} examples={examples} saved={saved} onStart={openQuiz} />
      )}
      {/* 정부 · 공공기관이 아님(스토어 정책). 결과 · 소개 어느 쪽이든 맨 아래 */}
      <SupportSourceNote url={GOV24_BENEFITS_URL} label="출처: 정부24 (www.gov.kr)" className="px-6 pb-8" />
      {quizShown && <AppSupportQuiz initialAnswers={lastAnswers} stalled={stalled} onClose={closeQuiz} onDone={onDone} />}
    </div>
  );
}

/** 결과. 웹 결과 화면(머리 · 등급 고르기 · 분야별 묶음)을 카드로. */
function SupportResult({
  name,
  result,
  totalCount,
  asOf,
  saved,
  onRestart,
}: {
  name?: string;
  result: AppSupportResult;
  totalCount: number;
  asOf: string;
  saved: Set<string>;
  onRestart: () => void;
}) {
  const [grade, setGrade] = useState<SupportEligibilityGrade | "all">("all");
  const counts = result.gradeCounts;
  const head = supportResultHeadline(name, counts);
  const groups = filterGroupsByGrade(result.groups, grade);
  // 세 칸이 모두 0 이거나 보여 줄 카드가 하나도 없으면(그사이 제도가 끝났거나 사업주 전용 · 가능성 낮음만 남음) 빈 결과로 본다
  const empty = visibleSupportCount(counts) === 0 || result.groups.every((g) => g.items.length === 0);
  return (
    <div className="space-y-4 px-5 pb-6">
      <AppSupportMatchViewTracker sessionId={result.sessionId} items={result.tracked} />
      {/* 고워크 홈 카드처럼(12/7): 위 작은 파란 글씨(무엇) · 아래 굵은 두 줄 · 오른쪽 3D 그림 */}
      <section className="@container rounded-card bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body-3 font-semibold text-baro-blue-600">
              {asOf} 기준 · {totalCount.toLocaleString("ko-KR")}개 가운데 찾았어요
            </p>
            <h2 className="mt-1 text-title-3 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
              {empty ? (
                <>
                  지금 조건에 맞는
                  <br />
                  지원제도를 찾지 못했어요
                </>
              ) : (
                <>
                  {head.lead}
                  <br />
                  지원제도 <span className="text-atomic-blue-600">{head.count}개</span>를 찾았어요
                </>
              )}
            </h2>
          </div>
          <AppArt name="pouch" priority className="size-20 shrink-0 @max-[19em]:hidden" />
        </div>
        {!empty && (
          <ul className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-baro-field py-3">
            {GRADES.map((g) => (
              <li key={g} className="flex flex-col justify-end text-center">
                <span className="block text-body-3 text-slate-600">{SUPPORT_ELIGIBILITY_GRADE_LABELS[g]}</span>
                <span className="mt-0.5 block text-title-3 font-semibold text-slate-900">{counts[g]}개</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-body-3 break-keep text-slate-600">
          입력하신 조건 기준의 참고 정보예요. 최종 신청 가능 여부는 각 운영기관에서 확인해 주세요.
        </p>
        <button
          type="button"
          onClick={onRestart}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
        >
          조건 바꿔서 다시 찾기
        </button>
      </section>

      {!empty && (
        <>
          {/* 일자리 정렬과 같은 네 칸 나눔 단추(12/7). 흰 바탕 하나가 고른 칸으로 좌우로 미끄러진다 */}
          <div role="group" aria-label="가능성으로 거르기" className="relative grid grid-cols-4 rounded-xl bg-slate-200/70 p-1">
            <span
              aria-hidden
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(${(["all", ...GRADES] as const).indexOf(grade) * 100}%)` }}
            />
            {(["all", ...GRADES] as const).map((g) => {
              const on = g === grade;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setGrade(g)}
                  className={cn(
                    "relative min-h-10 rounded-lg px-1 py-1 text-body-2 leading-tight break-keep transition-colors duration-300",
                    on ? "font-semibold text-slate-900" : "font-medium text-slate-600",
                  )}
                >
                  {g === "all" ? "전체" : SUPPORT_ELIGIBILITY_GRADE_LABELS[g]}
                </button>
              );
            })}
          </div>

          {groups.map(({ category, label, items }) => (
            <section key={category} className="ah-swap">
              <h3 className="px-1 pb-2 text-body-1 font-semibold text-slate-900">
                {label} <span className="font-medium text-slate-600">{items.length}</span>
              </h3>
              <ul className="space-y-3">
                {items.map((card) => (
                  <ProgramCard key={card.id} card={card} graded saved={saved.has(card.id)} />
                ))}
              </ul>
            </section>
          ))}
          {groups.length === 0 && (
            <p className="rounded-card bg-white px-5 py-8 text-center text-body-2 text-slate-600">
              {grade === "all" ? "지금 조건에 맞는 지원제도를 찾지 못했어요" : `${SUPPORT_ELIGIBILITY_GRADE_LABELS[grade]}인 지원제도가 없어요`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** 아직 지원금 찾기를 안 한 사람: 소개. */
function SupportIntro({
  totalCount,
  examples,
  saved,
  onStart,
}: {
  totalCount: number;
  examples: AppSupportCard[];
  saved: Set<string>;
  onStart: () => void;
}) {
  return (
    <div className="space-y-4 px-5 pb-6">
      {/* 고워크 홈 카드처럼(12/7): 위 작은 파란 글씨 · 굵은 두 줄 · 오른쪽 3D 그림 · 큰 단추 */}
      <section className="@container rounded-card bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body-3 font-semibold text-baro-blue-600">무료 · 2~3분이면 끝나요</p>
            <h2 className="mt-1 text-title-3 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
              놓치고 있는 취업{"\u00a0·\u00a0"}교육
              <br />
              혜택을 찾아 드려요
            </h2>
            {totalCount > 0 && (
              <p className="mt-1.5 text-body-2 break-keep text-slate-600">
                지원제도 {totalCount.toLocaleString("ko-KR")}개 가운데 맞는 것만 골라요
              </p>
            )}
          </div>
          <AppArt name="pouch" priority className="size-20 shrink-0 @max-[19em]:hidden" />
        </div>
        <button
          type="button"
          onClick={onStart}
          className="mt-4 flex h-14 w-full items-center justify-center gap-1 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
        >
          지원금 찾기
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </section>

      <section className="rounded-card bg-white p-6">
        <h3 className="text-title-3 font-semibold text-slate-900">이렇게 진행돼요</h3>
        <ol className="mt-4 space-y-4">
          {HOW.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-2 font-semibold text-slate-800">
                {i + 1}
              </span>
              <span>
                <span className="block text-body-1 font-semibold text-slate-900">{s.title}</span>
                <span className="block text-body-2 break-keep text-slate-700">{s.why}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {examples.length > 0 && (
        <section>
          <h3 className="px-1 pb-2 text-body-1 font-semibold text-slate-900">분야별 지원제도 예시</h3>
          <ul className="space-y-3">
            {examples.map((card) => (
              <ProgramCard key={card.id} card={card} graded={false} saved={saved.has(card.id)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/*
  결과 카드 노출 기록(웹 결과 화면 SupportMatchViewTracker 와 같은 SUPPORT_MATCH_VIEWED). 앱은 결과가 탭 첫 화면이라
  탭에 들어올 때마다 그려진다 → 결과 세션마다 이 기기에서 한 번만(sessionStorage), 다시 찾아 세션이 바뀌면 그 결과를 다시 기록한다.
  context 는 "app_tab" 으로 웹("result_page")과 나눈다(관리자 통계는 context 로 거르지 않아 집계는 그대로).
*/
const MATCH_VIEWED_KEY = "baro:app-support-match-viewed:";

function AppSupportMatchViewTracker({ sessionId, items }: { sessionId: string; items: SupportMatchViewItem[] }) {
  useEffect(() => {
    if (items.length === 0) return;
    const key = MATCH_VIEWED_KEY + sessionId;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // 저장소를 못 쓰면(사생활 보호 등) 기록하지 않는다: 탭마다 쌓이는 것보다 낫다
      return;
    }
    const anonymousId = getOrCreateAnonymousId() || undefined;
    for (const item of items) {
      void trackSupportMatchViewedAction({ ...item, anonymousId, context: "app_tab" }).catch(() => {});
    }
  }, [sessionId, items]);
  return null;
}
