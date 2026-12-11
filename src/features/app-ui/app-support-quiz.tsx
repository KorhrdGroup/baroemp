"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { REGION_LABELS, EMPLOYMENT_STATUS_LABELS } from "@/lib/labels";
import { BirthYearPicker } from "@/features/support/birth-year-picker";
import { LastWorkedInput } from "@/features/support/last-worked-input";
import { SUPPORT_JOB_CATEGORY_OPTIONS } from "@/features/profile/job-category-options";
import {
  getResumableSupportSessionAction,
  getSupportAssessmentPrefillAction,
  saveSupportProgressAction,
  submitSupportAssessmentAction,
} from "@/features/support/support-actions";
import type { AgeGroup, DesiredStartTiming, EmploymentStatus, Region, SupportAssessmentAnswers } from "@/types";
import { SensitiveTraitConsent } from "@/features/support/sensitive-trait-consent";
import { AppAssessmentWaiting } from "./app-assessment-waiting";
import { isSensitiveTrait } from "@/lib/support/sensitive-consent";

/*
  앱 지원금 찾기 질문(확정안 support.tsx SupportQuiz, 12/9 8차). 화면 전체를 덮고, 위에 묶음 세 칸 진행 막대 · 아래 큰 다음 단추.
  질문 항목 · 답 코드 · 저장 · 계산은 웹 지원금 찾기(features/support/support-flow.tsx)와 같다(같은 서버 동작을 부른다).
  문구는 확정안대로(웹보다 부드러운 말). 웹에만 있던 두 가지 덧질문도 그대로 둔다:
  재직 중이면 "어떤 직종에서 일하고 계신가요?(선택)", 쉰 기간이 있으면 "몇 개월 정도".
  처음 답은 지난번 답(마지막으로 마친 지원금 찾기) → 그 위에 하다 만 진단 순으로 미리 골라 둔다. 프로필 값은 빈 칸만 채운다.
  불러오기가 끝날 때까지 "다음"은 막고, 그사이 사용자가 고른 항목은 불러온 값으로 덮지 않는다.
  회원만 연다(손님은 부른 쪽이 로그인 시트를 띄운다). 그래서 비회원 번호는 쓰지 않는다.
*/

type Answers = SupportAssessmentAnswers;
type Kind = "year" | "grid" | "multi" | "single" | "scale";
type Opt = { key: string; label: string; on: (a: Answers) => boolean; patch: Partial<Answers> };
type Step = { id: keyof Answers; group: number; title: string; help?: string; kind: Kind; options?: Opt[]; filled: (a: Answers) => boolean };

const GROUPS = ["기본 정보", "취업 현황", "교육·지원 의향"];

const one = <K extends keyof Answers>(field: K, pairs: [Answers[K], string][]): Opt[] =>
  pairs.map(([value, label]) => ({
    key: String(value),
    label,
    on: (a) => a[field] === value,
    patch: { [field]: value } as Partial<Answers>,
  }));

const HOUSEHOLD: [string, string][] = [
  ["single_parent", "한부모 가정이에요"],
  ["disability", "본인 또는 가족에게 장애가 있어요"],
  ["basic_livelihood", "기초생활수급 · 차상위 가구예요"],
  ["veteran", "국가유공자 · 보훈 대상이에요"],
];

/* 답 코드는 웹과 같고 글만 확정안 말로(웹: 즉시 · 1개월 이내 · … · 미정) */
const START_TIMING: [DesiredStartTiming, string][] = [
  ["immediately", "바로"],
  ["within_1_month", "1개월 안에"],
  ["within_3_months", "3개월 안에"],
  ["within_6_months", "6개월 안에"],
  ["undecided", "아직 정하지 않았어요"],
];

const STEPS: Step[] = [
  { id: "birthYear", group: 0, kind: "year", title: "출생연도를 알려주세요", help: "연령 조건이 있는 제도를 정확히 찾아 드리기 위해 필요해요.", filled: (a) => Boolean(a.birthYear) },
  {
    id: "region",
    group: 0,
    kind: "grid",
    title: "거주지역이 어디인가요?",
    options: one("region", Object.entries(REGION_LABELS) as [Region, string][]),
    filled: (a) => Boolean(a.region),
  },
  {
    id: "householdTraits",
    group: 0,
    kind: "multi",
    title: "해당되는 항목이 있나요?",
    help: "우선지원 대상 제도를 안내하는 데만 써요. 여러 개를 고를 수 있어요.",
    filled: (a) => (a.householdTraits?.length ?? 0) > 0,
  },
  {
    id: "employmentStatus",
    group: 1,
    kind: "single",
    title: "현재 취업 상태는 어떤가요?",
    options: (["employed", "unemployed", "career_break", "preparing_retirement", "retired_seeking"] as EmploymentStatus[]).map((code) => ({
      key: code,
      label: EMPLOYMENT_STATUS_LABELS[code],
      on: (a) => a.employmentStatus === code,
      // 재직 중이 아니면 직종 덧답을 지운다(웹과 같다)
      patch: code === "employed" ? { employmentStatus: code } : { employmentStatus: code, currentJobCategory: undefined },
    })),
    filled: (a) => Boolean(a.employmentStatus),
  },
  {
    id: "employmentInsuranceHistory",
    group: 1,
    kind: "single",
    title: "최근 3년 안에 고용보험에 가입된 적이 있나요?",
    help: "실업급여 · 국민취업지원제도 등 받을 수 있는 제도가 달라져요.",
    options: one("employmentInsuranceHistory", [
      ["yes", "네, 다닌 적 있어요"],
      ["no", "아니요, 없어요"],
      ["unknown", "잘 모르겠어요"],
    ]),
    filled: (a) => Boolean(a.employmentInsuranceHistory),
  },
  {
    id: "incomeBand",
    group: 1,
    kind: "single",
    title: "가구 소득 수준을 대략 골라 주세요",
    help: "정확하지 않아도 괜찮아요. 소득 조건이 있는 제도는 \"확인 필요\"로 알려 드려요.",
    options: one("incomeBand", [
      ["low", "낮은 편이에요"],
      ["middle", "보통이에요"],
      ["high", "높은 편이에요"],
      ["unknown", "잘 모르겠어요"],
    ]),
    filled: (a) => Boolean(a.incomeBand),
  },
  {
    id: "desiredStartTiming",
    group: 1,
    kind: "single",
    title: "언제부터 일하고 싶으세요?",
    options: one("desiredStartTiming", START_TIMING),
    filled: (a) => Boolean(a.desiredStartTiming),
  },
  {
    id: "careerBreak",
    group: 1,
    kind: "single",
    title: "일을 쉰 기간이 있나요?",
    options: [
      { key: "yes", label: "있어요", on: (a) => a.careerBreak === true, patch: { careerBreak: true } },
      { key: "no", label: "없어요", on: (a) => a.careerBreak === false, patch: { careerBreak: false, careerBreakMonths: undefined } },
    ],
    filled: (a) => a.careerBreak !== undefined,
  },
  {
    id: "trainingWillingness",
    group: 2,
    kind: "scale",
    title: "직업훈련 · 교육에 참여할 생각이 있나요?",
    help: "훈련 지원 제도를 안내하는 데 써요.",
    filled: (a) => typeof a.trainingWillingness === "number",
  },
  {
    id: "openToGovSupport",
    group: 2,
    kind: "single",
    title: "정부 · 지자체 지원제도를 활용할 생각이 있나요?",
    help: "참고로만 쓰고, 맞는 정도 계산에는 넣지 않아요.",
    options: one("openToGovSupport", [
      [true, "네, 적극 활용하고 싶어요"],
      [false, "아니요, 참고만 할게요"],
    ]),
    filled: (a) => a.openToGovSupport !== undefined,
  },
];

/*
  가입할 때 "내 정보 입력"에서 이미 답한 것(프로필)과 겹치는 질문. 프로필에 값이 있으면 질문에 앞서 "적어 두신 정보로 진행할까요?"를 한 번 묻고,
  "이대로 진행"이면 이 질문들은 건너뛴다(값은 그대로 답으로 쓴다). 방금 적은 것을 곧바로 또 묻는다는 느낌을 없애려는 것.
  쉰 기간(careerBreak)은 프로필에서 따로 묻지 않아 넣지 않는다.
  지역도 넣지 않는다: 프로필은 "일하고 싶은 지역", 여기는 "거주지역"이라 뜻이 달라, 건너뛰면 사는 곳 기준 제도가 어긋날 수 있다(값은 미리 골라 두기만 한다).
*/
const PROFILE_FACTS: { id: keyof Answers; label: string; text: (a: Partial<Answers>) => string | undefined }[] = [
  { id: "employmentStatus", label: "취업 상태", text: (a) => (a.employmentStatus ? EMPLOYMENT_STATUS_LABELS[a.employmentStatus] : undefined) },
  { id: "desiredStartTiming", label: "일 시작 시기", text: (a) => START_TIMING.find(([code]) => code === a.desiredStartTiming)?.[1] },
  {
    id: "trainingWillingness",
    label: "직업훈련 · 교육",
    text: (a) => (typeof a.trainingWillingness === "number" ? (a.trainingWillingness >= 3 ? "참여할 생각이 있어요" : "참여할 생각이 없어요") : undefined),
  },
];
/* 불러오기가 이보다 늦으면 확인 화면을 기다리지 않고 첫 질문부터 시작한다(빈 화면으로 오래 세워 두지 않게) */
const CONFIRM_WAIT_MS = 1200;

const ANALYZE = ["입력하신 조건을 정리하고 있어요", "조건에 맞는 지원제도를 찾고 있어요", "자격 요건을 확인하고 있어요", "결과를 준비하고 있어요"];
/* 찾는 중 화면의 오리 말풍선(단계마다) · 둘레 그림(지원금 주머니 · 내일배움카드 · 서류 · 체크). 직업진단 기다리는 화면과 같은 모양(12/11 피드백) */
const ANALYZE_SAY = ["조건을 살펴보고 있어요", "받을 수 있는 지원금을 찾는 중이에요", "자격이 되는지 확인할게요", "거의 다 찾았어요"];
const ANALYZE_ART = ["pouch", "learncard", "cert", "check"] as const;
/* 0.7초마다 한 줄씩 체크 · 다 되면 100%를 잠깐 보이고 결과로 */
const ANALYZE_STEP_MS = 700;
const ANALYZE_HOLD_MS = 800;

/** 출생연도 → 연령대(웹 support-flow 와 같은 규칙. 계산은 출생연도 만 나이를 먼저 쓴다) */
function ageGroupOf(birthYear: number, thisYear: number): AgeGroup {
  const age = thisYear - birthYear;
  if (age < 30) return "20s";
  if (age < 40) return "30s";
  if (age < 50) return "40s";
  if (age < 60) return "50s";
  if (age < 70) return "60s";
  return "70plus";
}

/* 제출이 이만큼 지나도 끝나지 않으면(서버가 멈춤 등) 찾는 중 화면에 안내와 닫기 단추를 띄운다 */
const LOAD_TIMEOUT_MS = 5000;
const SUBMIT_TIMEOUT_MS = 15000;

export function AppSupportQuiz({
  initialAnswers,
  stalled,
  onClose,
  onDone,
}: {
  /** 마지막으로 마친 지원금 찾기의 답(없으면 빈 값) */
  initialAnswers: Answers;
  /** 계산은 끝났는데 부른 쪽이 그 결과를 몇 초 안에 읽지 못했다: 찾는 중 화면에 안내 · 닫기 */
  stalled: boolean;
  onClose: () => void;
  /** 계산이 끝났다(결과 세션). 부른 쪽이 결과를 다시 읽고 이 화면을 닫는다 */
  onDone: (sessionId: string) => void;
}) {
  const [thisYear] = useState(() => new Date().getFullYear());
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  // 지난 답 · 하다 만 진단을 다 불러왔는지("다음"은 그때까지 막는다)
  const [loaded, setLoaded] = useState(false);
  /*
    처음 찾는 사람(지난 답이 없음)은 프로필을 읽을 때까지 잠깐 기다렸다가(pending), 적어 둔 값이 있으면 확인 화면(confirm), 없으면 질문(quiz).
    지난 답이 있는 사람은 그 답이 이미 골라져 있어 바로 질문으로 간다.
  */
  const [phase, setPhase] = useState<"pending" | "confirm" | "quiz">(() => (initialAnswers.birthYear ? "quiz" : "pending"));
  // 프로필에서 온 값(확인 화면에 보일 줄) · "이대로 진행"으로 건너뛰는 질문
  const [facts, setFacts] = useState<{ id: keyof Answers; label: string; text: string }[]>([]);
  const [skip, setSkip] = useState<Set<keyof Answers>>(() => new Set());
  const [analyzing, setAnalyzing] = useState(-1);
  /** 민감정보 따로 동의를 펼친 가구 특성 코드(장애) */
  const [askingTrait, setAskingTrait] = useState<string | null>(null);
  const [resultId, setResultId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  // 결과로 넘기기는 한 번만(부른 쪽이 다시 그려도 되풀이하지 않게)
  const doneSent = useRef(false);
  // 불러오기 전에 사용자가 직접 고른 항목(불러온 값으로 덮지 않는다)
  const touched = useRef(new Set<keyof Answers>());
  /*
    진단 세션 번호를 내는 저장 줄. 문항 저장은 앞 저장이 끝난 뒤 그 번호로 이어서 보낸다(빨리 넘겨도 세션이 둘 생기지 않게).
    제출도 이 줄이 끝나기를 기다렸다가 같은 번호로 보낸다. 실패한 저장은 앞 번호를 그대로 넘긴다.
  */
  const saving = useRef<Promise<string | undefined>>(Promise.resolve(undefined));

  // 프로필 값(빈 칸만) · 하다 만 진단(그 답과 세션을 이어 쓴다)을 불러온다. 실패해도 그대로 진행
  // 서버 동작은 차례로 처리돼 앞 요청(노출 기록 등)이 밀리면 "다음"이 오래 막힌다 → LOAD_TIMEOUT_MS 가 지나면 불러오기 없이 진행하고,
  // 늦게 온 값은 버린다(그새 새 세션으로 저장했을 수 있어 이어 쓰면 세션이 갈린다)(12/9 리뷰)
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      alive = false;
      setLoaded(true);
    }, LOAD_TIMEOUT_MS);
    void Promise.all([
      getResumableSupportSessionAction({}).catch(() => null),
      getSupportAssessmentPrefillAction({}).catch(() => ({})),
    ]).then(([found, prefill]) => {
      if (!alive) return;
      clearTimeout(timer);
      const keep = [...touched.current];
      setAnswers((a) => {
        const merged: Answers = { ...prefill, ...a, ...(found?.answers ?? {}) };
        for (const k of keep) (merged as Record<string, unknown>)[k] = a[k];
        return merged;
      });
      if (found) saving.current = Promise.resolve(found.sessionId);
      // 하다 만 진단이 있으면 그 답을 이어 가므로 묻지 않는다. 그새 직접 고르기 시작했어도 묻지 않는다.
      const fromProfile =
        found || keep.length > 0
          ? []
          : PROFILE_FACTS.flatMap((p) => {
              const text = p.text(prefill);
              return text ? [{ id: p.id, label: p.label, text }] : [];
            });
      setFacts(fromProfile);
      setPhase((p) => (p === "pending" ? (fromProfile.length > 0 ? "confirm" : "quiz") : p));
      setLoaded(true);
    });
    const giveUp = setTimeout(() => setPhase((p) => (p === "pending" ? "quiz" : p)), CONFIRM_WAIT_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(giveUp);
    };
  }, []);

  // 제출이 오래 걸리면 안내(찾는 중 화면에 갇히지 않게)
  const submitting = analyzing >= 0;
  useEffect(() => {
    if (!submitting) return;
    const t = setTimeout(() => setSlow(true), SUBMIT_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [submitting]);

  // 찾는 중 화면: 0.7초마다 한 줄씩 체크, 다 돌고 계산도 끝났으면 결과로
  useEffect(() => {
    if (analyzing < 0) return;
    if (analyzing >= ANALYZE.length) {
      if (resultId && !doneSent.current) {
        // 100% · 모든 단계 체크 · "찾았어요!"를 잠깐 보이고 넘어간다(직업진단과 같은 까닭: 95%에서 바로 넘어가 보이지 않게)
        const t = setTimeout(() => {
          if (doneSent.current) return;
          doneSent.current = true;
          onDone(resultId);
        }, ANALYZE_HOLD_MS);
        return () => clearTimeout(t);
      }
      return;
    }
    const t = setTimeout(() => setAnalyzing((x) => x + 1), ANALYZE_STEP_MS);
    return () => clearTimeout(t);
  }, [analyzing, resultId, onDone]);

  const steps = skip.size > 0 ? STEPS.filter((x) => !skip.has(x.id)) : STEPS;
  const q = steps[i];
  const inGroup = steps.filter((x) => x.group === q.group);
  const nth = inGroup.indexOf(q) + 1;
  const last = i === steps.length - 1;
  // 확인 화면을 거쳐 온 사람은 첫 질문에서 뒤로 가면 그 화면으로 돌아간다
  const back = () => {
    if (i) setI(i - 1);
    else if (facts.length > 0) setPhase("confirm");
    else onClose();
  };
  const startQuiz = (useProfile: boolean) => {
    setSkip(new Set(useProfile ? facts.map((x) => x.id) : []));
    setI(0);
    setPhase("quiz");
  };
  const set = (patch: Partial<Answers>) => {
    for (const k of Object.keys(patch) as (keyof Answers)[]) touched.current.add(k);
    setAnswers((a) => ({ ...a, ...patch }));
    setError(null);
  };

  const next = () => {
    if (!loaded || !q.filled(answers)) return;
    if (!last) {
      setI(i + 1);
      // 문항을 넘길 때마다 서버에 남긴다(웹과 같다: 중간에 나가도 이어 하고, 관리자 통계에 잡힘). 실패해도 진행
      const snapshot = answers;
      saving.current = saving.current.then((sessionId) =>
        saveSupportProgressAction({ sessionId, answers: snapshot })
          .then((r) => r.sessionId)
          .catch(() => sessionId),
      );
      return;
    }
    const snapshot = answers;
    setSlow(false);
    setAnalyzing(0);
    saving.current
      .then((sessionId) => submitSupportAssessmentAction({ sessionId, answers: snapshot }))
      .then((r) => setResultId(r.sessionId))
      .catch(() => {
        setAnalyzing(-1);
        setError("결과를 찾는 중 문제가 생겼어요. 다시 눌러 주세요.");
      });
  };

  if (analyzing >= 0)
    return (
      <div data-wizard="true" role="dialog" aria-modal="true" aria-label="지원금 찾기">
        <AppAssessmentWaiting
          title="지원제도를 찾고 있어요"
          steps={ANALYZE}
          say={ANALYZE_SAY}
          doneSay="찾았어요!"
          orbitArt={[...ANALYZE_ART]}
          expectSeconds={(ANALYZE.length * ANALYZE_STEP_MS) / 1000}
          done={analyzing >= ANALYZE.length && Boolean(resultId)}
        >
          {(slow || stalled) && (
            <div role="alert" className="mt-10 w-full max-w-xs text-center">
              <p className="text-body-2 break-keep text-slate-700">
                생각보다 오래 걸리고 있어요. 닫고 잠시 뒤 지원금 탭을 다시 열어 주세요.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
              >
                닫기
              </button>
            </div>
          )}
        </AppAssessmentWaiting>
      </div>
    );

  if (phase !== "quiz")
    return (
      <div data-wizard="true" className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="지원금 찾기">
        <div className="mx-auto w-full max-w-xl pt-[env(safe-area-inset-top)]">
          <div className="flex h-14 items-center justify-end px-2">
            <button type="button" aria-label="닫기" onClick={onClose} className="flex size-12 items-center justify-center text-slate-800">
              <X className="size-6" aria-hidden />
            </button>
          </div>
        </div>
        {phase === "confirm" && (
          <>
            <div className="ah-swap mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-4 pb-6">
              <h2 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">적어 두신 정보로 진행할까요?</h2>
              <p className="mt-2 text-body-2 break-keep text-slate-700">이대로 진행하면 같은 질문은 다시 묻지 않아요.</p>
              <dl className="mt-6 divide-y divide-slate-200 rounded-2xl bg-slate-50 px-5">
                {facts.map((x) => (
                  <div key={x.id} className="flex items-center justify-between gap-4 py-4">
                    <dt className="shrink-0 text-body-2 font-medium text-slate-600">{x.label}</dt>
                    <dd className="text-right text-body-1 font-semibold break-keep text-slate-900">{x.text}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-body-3 break-keep text-slate-600">바뀐 내용이 있으면 아래 {"\"다시 답하기\""}를 눌러 주세요.</p>
            </div>
            <div className="mx-auto w-full max-w-xl space-y-2 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => startQuiz(true)}
                className="flex h-14 w-full items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
              >
                이대로 진행
              </button>
              <button
                type="button"
                onClick={() => startQuiz(false)}
                className="flex h-14 w-full items-center justify-center rounded-xl border border-slate-300 bg-white text-body-1 font-semibold text-slate-800"
              >
                다시 답하기
              </button>
            </div>
          </>
        )}
      </div>
    );

  // 고른 선택지도 글자 굵기는 그대로(테두리 · 색 · 체크로 구분) — 굵어지면 줄바꿈이 달라져 선택지가 움직인다(직업진단과 같게, 12/10)
  const optionClass = (on: boolean) =>
    cn(
      "flex min-h-15 w-full items-center gap-3 rounded-xl border px-4 text-left text-body-1 font-medium",
      on ? "border-slate-800 bg-white text-slate-900" : "border-slate-300 text-slate-800",
    );

  const traits = answers.householdTraits ?? [];
  const toggleTrait = (code: string) => {
    // 장애(민감정보)는 바로 고르지 않고 따로 동의를 먼저 받는다(lib/support/sensitive-consent)
    if (isSensitiveTrait(code) && !traits.includes(code)) {
      setAskingTrait(code);
      return;
    }
    setAskingTrait(null);
    set({
      householdTraits:
        code === "none" ? ["none"] : traits.includes(code) ? traits.filter((x) => x !== code) : [...traits.filter((x) => x !== "none"), code],
    });
  };

  return (
    // data-wizard: 웹 질문과 같은 표시. 아래 탭 줄을 감춘다(globals.css)
    <div data-wizard="true" className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="지원금 찾기">
      <div className="mx-auto w-full max-w-xl pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between px-2">
          <button type="button" aria-label="이전" onClick={back} className="flex size-12 items-center justify-center text-slate-800">
            <ChevronLeft className="size-6" aria-hidden />
          </button>
          <p className="text-body-1 font-semibold text-slate-900">{GROUPS[q.group]}</p>
          <button type="button" aria-label="닫기" onClick={onClose} className="flex size-12 items-center justify-center text-slate-800">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <ol aria-hidden className="flex gap-1 px-5">
          {GROUPS.map((g, k) => {
            const n = steps.filter((x) => x.group === k).length;
            const done = k < q.group ? n : k === q.group ? nth : 0;
            return (
              <li key={g} className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                <span className="ah-bar block h-full rounded-full bg-slate-800" style={{ width: `${n ? (done / n) * 100 : k < q.group ? 100 : 0}%` }} />
              </li>
            );
          })}
        </ol>
      </div>

      <div key={i} className="ah-swap mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-7 pb-6 [html[data-ah-big]_&]:pt-5">
        <p className="text-body-2 font-medium text-slate-600">
          {nth}/{inGroup.length}
        </p>
        <h2 className="mt-1 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{q.title}</h2>
        {q.help && <p className="mt-2 text-body-2 break-keep text-slate-700">{q.help}</p>}
        <div className="mt-6">
          {q.kind === "year" && (
            <>
              <BirthYearPicker
                tone="app"
                value={answers.birthYear}
                thisYear={thisYear}
                onChange={(birthYear) => set({ birthYear, ageGroup: ageGroupOf(birthYear, thisYear) })}
              />
              {answers.birthYear && (
                <p className="mt-4 text-body-2 text-slate-700">만 {thisYear - answers.birthYear}세 기준으로 연령 조건을 확인해 드려요.</p>
              )}
            </>
          )}
          {q.kind === "grid" && (
            <div className="grid grid-cols-3 gap-2">
              {q.options!.map((o) => (
                <button key={o.key} type="button" aria-pressed={o.on(answers)} onClick={() => set(o.patch)} className={cn(optionClass(o.on(answers)), "justify-center px-0")}>
                  {o.label}
                </button>
              ))}
            </div>
          )}
          {q.kind === "single" && (
            <div className="space-y-2">
              {q.options!.map((o) => {
                const on = o.on(answers);
                return (
                  <div key={o.key}>
                    <button type="button" aria-pressed={on} onClick={() => set(o.patch)} className={optionClass(on)}>
                      <span className="flex-1 break-keep">{o.label}</span>
                      {/* 체크 자리는 고르기 전에도 비워 둔다(고를 때 줄바꿈이 바뀌지 않게) */}
                      <Check className={cn("size-5 shrink-0 text-slate-900", !on && "invisible")} aria-hidden />
                    </button>
                    {/* 웹에 있는 덧질문: 재직 중이면 직종(선택) */}
                    {q.id === "employmentStatus" && o.key === "employed" && on && (
                      <div className="mt-2 rounded-xl bg-baro-field p-3">
                        <p className="px-1 pb-2 text-body-2 font-medium text-slate-700">어떤 직종에서 일하고 계신가요? (선택)</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {SUPPORT_JOB_CATEGORY_OPTIONS.map((c) => {
                            const picked = answers.currentJobCategory === c.code;
                            return (
                              <button
                                key={c.code}
                                type="button"
                                aria-pressed={picked}
                                onClick={() => set({ currentJobCategory: c.code })}
                                className={cn(
                                  "min-h-11 rounded-lg border px-2 py-2 text-body-3 break-keep",
                                  picked ? "border-slate-800 bg-white font-semibold text-slate-900" : "border-slate-300 bg-white font-medium text-slate-800",
                                )}
                              >
                                {c.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {/* 웹에 있는 덧질문: 쉰 기간이 있으면 마지막으로 일한 때(연 · 월) → 쉰 개월 수로 바꿔 담는다 */}
                    {q.id === "careerBreak" && o.key === "yes" && on && (
                      <div className="mt-2 rounded-xl bg-baro-field px-4 py-4">
                        <LastWorkedInput months={answers.careerBreakMonths} onChange={(careerBreakMonths) => set({ careerBreakMonths })} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {q.kind === "multi" && (
            <div className="space-y-2">
              {[...HOUSEHOLD, ["none", "해당사항 없어요"] as [string, string]].map(([code, label]) => {
                const on = traits.includes(code);
                return (
                  <button key={code} type="button" aria-pressed={on} onClick={() => toggleTrait(code)} className={optionClass(on)}>
                    <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
                      {on && <Check className="size-4" aria-hidden />}
                    </span>
                    <span className="flex-1 break-keep">{label}</span>
                  </button>
                );
              })}
              {askingTrait && (
                <SensitiveTraitConsent
                  onCancel={() => setAskingTrait(null)}
                  onAgree={() => {
                    set({ householdTraits: [...traits.filter((x) => x !== "none"), askingTrait], sensitiveConsentAt: new Date().toISOString() });
                    setAskingTrait(null);
                  }}
                />
              )}
            </div>
          )}
          {q.kind === "scale" && (
            <>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={answers.trainingWillingness === n}
                    onClick={() => set({ trainingWillingness: n })}
                    className={cn(optionClass(answers.trainingWillingness === n), "justify-center px-0")}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="mt-2 flex justify-between text-body-3 text-slate-600">
                <span>전혀 없음</span>
                <span>매우 높음</span>
              </p>
            </>
          )}
        </div>
        {error && <p className="mt-6 text-body-2 font-medium text-red-600">{error}</p>}
      </div>

      <div className="mx-auto w-full max-w-xl px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={!loaded || !q.filled(answers)}
          onClick={next}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {last ? "결과 확인하기" : "다음"}
        </button>
      </div>
    </div>
  );
}
