"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Bell, Check, ChevronDown, ChevronLeft, ChevronRight, FileEdit, GraduationCap, Headphones, Info, MapPin, RotateCcw, Sparkles, X } from "lucide-react";
import { Art, FinalDuck, type ArtName } from "./duck";
import { cn } from "@/lib/utils";
import { CITY, type Row } from "./data";
import { BackButton } from "./detail";
import { useStoredWish } from "./onboarding";
import { CategoryIcon } from "./parts";
import { read, subscribe, write } from "./toast";

/*
  확정안 직업진단(12/7). 웹사이트 /assessment(assessment-intro · assessment-wizard · result-view)를 앱 모양으로 옮겼다.
  - 시작: 웹사이트 소개와 같은 말(약 3~5분 · 결과 바로 확인), 진행 순서 셋, 결과 예시, "지금까지 해 온 일"을 누르면 그 답을 채운 채 바로 시작
  - 질문: 웹사이트 25문항(다섯 묶음) 중 결과를 가르는 12문항만, 네 묶음. 지역 · 근무형태 · 연령은 첫 설정 · 지원금 찾기에서 받으니 뺐다. 문구는 웹사이트 그대로
  - 결과: 지금 바로 지원할 수 있는 직업 셋(적합도 · 맞는 이유 · 공고 수) → 준비하면 열리는 직업(필요한 자격 · 과정) → 이제 이렇게 해 보세요
  점수는 시안용 간단한 규칙이다(웹사이트는 scoreMap 가중치). 로그인 전에도 해 볼 수 있고, 결과에서 가입을 권한다(웹사이트와 같게)
  회원(김영희)은 이미 진단을 마쳐(홈 다음 할 일 2단계) 결과부터 보인다. 답은 sessionStorage(zz-assess)
*/

type Answers = Record<string, string | string[]>;
type Q = { id: string; group: number; title: string; help?: string; kind: "single" | "multi" | "scale"; options?: string[]; none?: string; ends?: [string, string] };

const GROUPS = ["경력 · 역량", "직업 성향", "근무 조건", "준비 · 교육 의향", "AI 맞춤 질문"];
const AI_GROUP = 4;
const FIELDS = ["사무/행정", "영업/상담", "서비스", "교육", "복지/돌봄", "생산/현장", "운전/배송", "자영업", "주부/경력단절", "기타"];
const QUESTIONS: Q[] = [
  { id: "field", group: 0, kind: "single", title: "지금까지 가장 오래 일한 분야는 무엇인가요?", options: FIELDS },
  { id: "years", group: 0, kind: "single", title: "전체 경력 기간은 어느 정도인가요?", options: ["1년 미만", "1~5년", "5~10년", "10년 이상"] },
  {
    id: "certs",
    group: 0,
    kind: "multi",
    title: "현재 보유하고 있는 자격증이 있다면 모두 선택해주세요.",
    help: "해당하는 항목이 없다면 '없어요'를 골라 주세요.",
    options: ["요양보호사", "사회복지사 2급", "컴퓨터활용능력", "1종 보통 운전면허", "경비지도사", "직업상담사 2급"],
    none: "없어요",
  },
  { id: "people", group: 1, kind: "scale", title: "사람을 직접 상대하는 일이 어떤가요?", ends: ["부담스럽다", "자신 있다"] },
  { id: "care", group: 1, kind: "scale", title: "어르신이나 도움이 필요한 분을 돕는 일에 거부감이 있나요?", ends: ["거부감이 많다", "전혀 없다"] },
  { id: "admin", group: 1, kind: "scale", title: "문서 작성이나 행정 업무는 어떤가요?", ends: ["어렵고 낯설다", "익숙하고 자신 있다"] },
  { id: "body", group: 1, kind: "scale", title: "몸을 움직이는 일이 어느 정도 가능하신가요?", ends: ["체력적으로 어렵다", "충분히 가능하다"] },
  { id: "team", group: 1, kind: "single", title: "혼자 일하는 것과 사람들과 함께 일하는 것 중 어느 쪽을 선호하나요?", options: ["혼자 일하는 것이 좋다", "상황에 따라 다르다", "함께 일하는 것이 좋다"] },
  { id: "weekend", group: 2, kind: "single", title: "주말 근무가 가능하신가요?", options: ["가능하다", "상황에 따라 가능하다", "불가능하다"] },
  { id: "hours", group: 2, kind: "single", title: "희망하는 근무 시간대는 언제인가요?", options: ["풀타임", "오전", "오후", "시간제", "상관없음"] },
  { id: "edu", group: 3, kind: "scale", title: "취업을 위해 자격증이나 교육을 준비할 의향이 있나요?", ends: ["의향이 적다", "적극적으로 준비"] },
  {
    id: "cost",
    group: 3,
    kind: "single",
    title: "교육비에 대해서는 어떻게 생각하시나요?",
    help: "부담 없이 솔직하게 답해 주세요. 정답은 없어요.",
    options: ["무료·지원되는 과정만 가능하다", "부담이 적으면 가능하다", "취업에 도움이 되면 투자할 수 있다", "적극적으로 준비할 수 있다"],
  },
];

/** 시안 회원 김영희의 지난 답(사무 · 고객응대 20년, 요양보호사 자격을 막 땀 - 자기소개서 예시와 같은 사람). */
const MEMBER: Answers = {
  field: "사무/행정",
  years: "10년 이상",
  certs: ["요양보호사"],
  people: "4",
  care: "5",
  admin: "3",
  body: "4",
  team: "함께 일하는 것이 좋다",
  weekend: "상황에 따라 가능하다",
  hours: "풀타임",
  edu: "4",
  cost: "부담이 적으면 가능하다",
  ai_care: "시설에서 여럿과 함께 (요양원 · 주간보호)",
  ai_office: "손님 응대 · 전화",
  ai_commute: "30분 이내",
};

/**
 * AI 맞춤 질문(12/9, 앱과 같은 흐름). 기본 문항 답을 보고 2~3개를 더 묻는다.
 * 시안은 규칙으로 고르지만, 앱에서는 AI가 답을 읽고 만든다. 기본 문항 답만 보고 정하므로 답하는 중에 목록이 바뀌지 않는다
 */
function aiQuestions(a: Answers): Q[] {
  const certs = (a.certs as string[] | undefined) ?? [];
  const out: Q[] = [];
  if (certs.includes("요양보호사") || num(a, "care") >= 4)
    out.push({
      id: "ai_care",
      group: AI_GROUP,
      kind: "single",
      title: "돌봄 일을 한다면 어디가 더 편하세요?",
      help: certs.includes("요양보호사") ? "요양보호사 자격이 있으셔서 여쭤봐요." : "돌봄에 거부감이 없다고 하셔서 여쭤봐요.",
      options: ["어르신 댁에 방문해서(방문요양)", "시설에서 여럿과 함께 (요양원 · 주간보호)", "둘 다 괜찮아요"],
    });
  if (a.field === "사무/행정" || a.field === "영업/상담")
    out.push({
      id: "ai_office",
      group: AI_GROUP,
      kind: "single",
      title: `${a.field} 일 중에서 가장 자신 있는 건 무엇인가요?`,
      help: `${a.field} 경력이 있으셔서 여쭤봐요.`,
      options: ["손님 응대 · 전화", "서류 · 엑셀 정리", "회계 · 경리", "다른 직원 챙기기"],
    });
  else if (num(a, "body") >= 4)
    out.push({ id: "ai_body", group: AI_GROUP, kind: "single", title: "서서 일하는 시간은 하루에 어느 정도 괜찮으세요?", help: "몸 쓰는 일이 괜찮다고 하셔서 여쭤봐요.", options: ["2시간 이내", "4시간 정도", "하루 종일 괜찮아요"] });
  out.push({ id: "ai_commute", group: AI_GROUP, kind: "single", title: "출퇴근은 얼마나 걸려도 괜찮으세요?", help: "집 가까운 공고를 먼저 보여 드릴게요.", options: ["30분 이내", "1시간 이내", "상관없어요"] });
  return out.slice(0, 3);
}

/* 시작 화면 "지금까지 해 온 일" 빠른 고르기 → 첫 문항 답(웹사이트 assessment-intro 와 같은 여섯) */
const QUICK: { label: string; field: string }[] = [
  { label: "요양보호·돌봄", field: "복지/돌봄" },
  { label: "사무·행정", field: "사무/행정" },
  { label: "조리·급식", field: "생산/현장" },
  { label: "매장판매·서비스", field: "서비스" },
  { label: "교육·보육", field: "교육" },
  { label: "처음이에요", field: "주부/경력단절" },
];

/* ───────── 직업과 점수(시안용 규칙) ───────── */

type Trait = "people" | "care" | "admin" | "body";
type Occ = {
  id: string;
  name: string;
  /** 일자리 목록의 직종 묶음(공고 수 · 공고 보기) */
  cat: string;
  /** 직종 묶음보다 좁을 때 공고 제목에서 찾을 말(생활지원사는 요양보호 묶음 안의 일부) */
  q?: string;
  /** 이 일에 꼭 필요한 자격(없으면 준비하면 열리는 직업으로) */
  cert?: string;
  course?: { name: string; org: string; time: string };
  fields: string[];
  traits: Trait[];
  base: number;
};
const OCCS: Occ[] = [
  { id: "care", name: "요양보호사", cat: "care_worker", cert: "요양보호사", course: { name: "요양보호사 자격 과정", org: "한평생직업훈련", time: "약 2개월" }, fields: ["복지/돌봄"], traits: ["care", "body"], base: 44 },
  { id: "life", name: "생활지원사", cat: "care_worker", q: "생활지원", fields: ["복지/돌봄", "서비스", "교육"], traits: ["care", "people"], base: 40 },
  { id: "office", name: "사무 보조원", cat: "office_admin", fields: ["사무/행정", "영업/상담"], traits: ["admin", "people"], base: 38 },
  { id: "guard", name: "시설 경비원", cat: "security", fields: ["생산/현장", "자영업"], traits: ["body"], base: 42 },
  { id: "cook", name: "조리 보조원", cat: "cook", fields: ["생산/현장", "서비스", "자영업", "주부/경력단절"], traits: ["body"], base: 38 },
  { id: "clean", name: "시설 미화원", cat: "facility_cleaning", fields: ["생산/현장", "주부/경력단절"], traits: ["body"], base: 36 },
  { id: "drive", name: "배송 기사", cat: "logistics_driver", cert: "1종 보통 운전면허", course: { name: "1종 보통 운전면허", org: "운전면허학원", time: "약 1개월" }, fields: ["운전/배송"], traits: ["body"], base: 36 },
  {
    id: "social",
    name: "사회복지사",
    cat: "care_worker",
    cert: "사회복지사 2급",
    course: { name: "사회복지사 2급 학점은행 과정", org: "한평생원격교육원", time: "약 1년" },
    fields: ["복지/돌봄", "교육", "영업/상담"],
    traits: ["care", "people", "admin"],
    base: 40,
  },
];
const TRAIT_WHY: Record<Trait, string> = { people: "사람 대하는 일이 편해요", care: "돌봄에 거부감이 없어요", admin: "문서 일이 익숙해요", body: "몸 쓰는 일이 괜찮아요" };
const TRAIT_CHIP: Record<Trait, string> = { people: "사람 대하기", care: "돌봄", admin: "문서 일", body: "체력" };
function num(a: Answers, k: string) {
  return Number(a[k] ?? 3);
}

/** 결과 맨 위 AI 요약(12/9). 앱의 긴 문단 대신 해요체 두 문장 + 강점 칩 */
function summary(a: Answers, top: Occ) {
  const certs = ((a.certs as string[] | undefined) ?? []).filter((c) => c !== "없어요");
  const yrs = a.years === "10년 이상" ? "10년 넘게" : a.years === "5~10년" ? "5년 넘게" : "";
  const did = a.field === "주부/경력단절" ? "집안일과 가족 돌봄을 오래" : `${a.field} 일을${yrs ? ` ${yrs}` : ""}`;
  const own = certs.find((c) => c === top.cert || c === top.name);
  const first = own
    ? `${did} 해 오셨고 ${own} 자격도 있어서, 바로 일을 시작할 수 있어요.`
    : `${did} 해 오셔서, ${top.name} 일을 바로 시작하기 좋아요.`;
  const pref = a.ai_care?.toString().startsWith("시설")
    ? "여럿이 함께 일하는 시설이 더 잘 맞아요."
    : a.ai_care?.toString().startsWith("어르신 댁")
      ? "어르신 댁을 찾아가는 방문 일이 더 잘 맞아요."
      : a.ai_office
        ? `${String(a.ai_office).split(" · ")[0]} 경험은 어느 일터에서나 강점이에요.`
        : "답하신 성향을 보면 오래 다니기 좋은 일이에요.";
  const chips = [...certs.slice(0, 1), ...(a.years === "10년 이상" && a.field !== "주부/경력단절" ? [`${String(a.field).split("/")[0]} 10년+`] : []), ...(["people", "care", "admin", "body"] as Trait[]).filter((t) => num(a, t) >= 4).map((t) => TRAIT_CHIP[t])].slice(0, 4);
  return { text: `${first} ${pref}`, chips };
}

/** 미리 알아 두면 좋은 점(12/9). 걸리는 게 없으면 빈 목록 → 칸을 아예 안 보인다 */
function consider(o: Occ, a: Answers) {
  return [
    ...(!o.fields.includes(a.field as string) && !(o.cert && ((a.certs as string[] | undefined) ?? []).includes(o.cert)) ? ["처음 해 보는 일이라 처음 몇 주는 배우는 시간이 필요해요."] : []),
    ...((o.id === "care" || o.id === "guard") && a.weekend === "불가능하다" ? ["주말에도 일하는 곳이 많아요. 공고에서 근무 요일을 꼭 확인하세요."] : []),
    ...(o.traits.includes("body") && num(a, "body") <= 2 ? ["몸을 쓰는 일이 꽤 있어요."] : []),
  ];
}

function score(o: Occ, a: Answers) {
  const traits = o.traits.reduce((s, t) => s + num(a, t), 0) / o.traits.length; // 1~5
  const field = o.fields.includes(a.field as string) ? 12 : 0;
  const years = a.years === "10년 이상" ? 4 : a.years === "5~10년" ? 3 : 0;
  const weekend = o.id === "guard" || o.id === "care" ? (a.weekend === "가능하다" ? 5 : a.weekend === "불가능하다" ? -6 : 0) : 0;
  return Math.max(52, Math.min(96, Math.round(o.base + traits * 8 + field + years + weekend)));
}
const fitLabel = (s: number) => (s >= 85 ? "매우 잘 맞아요" : s >= 75 ? "잘 맞아요" : s >= 65 ? "도전해볼 만해요" : "준비가 더 필요해요");
// 적합도 색(웹사이트 진단 결과처럼): 매우 잘 맞아요 초록 · 잘 맞아요 파랑 · 그 아래 주황
const fitTone = (s: number) =>
  s >= 85
    ? { pill: "bg-emerald-50 text-emerald-700", num: "text-emerald-700", bar: "bg-emerald-500" }
    : s >= 75
      ? { pill: "bg-blue-50 text-baro-blue", num: "text-baro-blue", bar: "bg-baro-blue" }
      : { pill: "bg-amber-50 text-amber-700", num: "text-amber-600", bar: "bg-amber-500" };

function analyze(a: Answers) {
  const certs = (a.certs as string[] | undefined) ?? [];
  const rows = OCCS.map((o) => {
    const s = score(o, a);
    const why = [
      ...(o.cert && certs.includes(o.cert) ? [`${o.cert} 자격이 있어요`] : []),
      ...(o.fields.includes(a.field as string) ? [`${a.field} 경력을 살려요`] : []),
      ...o.traits.filter((t) => num(a, t) >= 4).map((t) => TRAIT_WHY[t]),
    ].slice(0, 2);
    return { o, s, why, ready: !o.cert || certs.includes(o.cert) };
  }).sort((x, y) => y.s - x.s);
  return { ready: rows.filter((r) => r.ready).slice(0, 3), later: rows.filter((r) => !r.ready).slice(0, 2) };
}

/* ───────── 저장 ───────── */

const KEY = "zz-assess";
function useAnswers(isNew: boolean): Answers | null {
  const raw = useSyncExternalStore(subscribe, () => read(KEY), () => null);
  return useMemo(() => (raw ? (JSON.parse(raw) as Answers) : isNew ? null : MEMBER), [raw, isNew]);
}

/** 일자리 목록의 진단 카드(12/8)가 쓰는 맨 위 추천 직업. 진단 전(손님)이면 null */
export function useAssessTop(isNew: boolean): { name: string; cat: string; q?: string } | null {
  const answers = useAnswers(isNew);
  return useMemo(() => (answers ? (analyze(answers).ready[0]?.o ?? null) : null), [answers]);
}

/* ───────── 화면 ───────── */

export function AssessmentHome({ isNew, jobs }: { isNew: boolean; jobs: Row[] }) {
  const answers = useAnswers(isNew);
  const [quiz, setQuiz] = useState<Answers | null>(null);
  const [jump, setJump] = useState(false);
  const home = isNew ? "/zz-home/final?who=new" : "/zz-home/final";

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <BackButton fallback={home} label="홈" />
          {answers && <span className="text-body-2 font-semibold text-slate-900">직업진단 결과</span>}
        </div>
      </header>
      {answers ? (
        <Result answers={answers} isNew={isNew} jobs={jobs} onRestart={() => setQuiz(answers)} />
      ) : (
        <Intro onStart={(first) => setQuiz(first ? { field: first } : {})} />
      )}
      {/* 시안 보기용(12/9): 기본 12문항을 건너뛰고 AI 맞춤 질문부터. 실제 앱에는 없다 */}
      <div className="px-5 pb-10">
        <button
          type="button"
          onClick={() => {
            setJump(true);
            setQuiz({ ...MEMBER });
          }}
          className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 text-body-2 font-medium text-slate-600"
        >
          <Sparkles className="size-4" aria-hidden />
          시안 보기용 · AI 맞춤 질문으로 바로 가기
        </button>
      </div>
      {quiz && (
        <Quiz
          start={quiz}
          jump={jump}
          onClose={() => {
            setQuiz(null);
            setJump(false);
          }}
          onDone={(a) => {
            write(KEY, JSON.stringify(a));
            setQuiz(null);
            setJump(false);
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}

const STEPS = [
  { title: "경력·희망 조건 고르기", body: "해 온 일과 원하는 근무 조건을 골라요." },
  { title: "성향 문항에 답하기", body: "어떤 일이 편한지 쉬운 질문에 답하고, AI가 답을 보고 몇 가지만 더 여쭤봐요." },
  { title: "맞는 직업 확인하기", body: "적합도와 준비도를 바로 보여드려요." },
];
const EXAMPLE = [
  { name: "요양보호사", tag: "바로 지원 가능" },
  { name: "시설 경비원", tag: "바로 지원 가능" },
  { name: "조리 보조원", tag: "자격 준비 필요" },
];

function Intro({ onStart }: { onStart: (field?: string) => void }) {
  return (
    <div className="space-y-4 px-5 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <section className="rounded-card bg-white p-6">
        <p className="flex flex-wrap gap-1.5">
          {["직업진단", "약 3~5분", "결과 바로 확인"].map((t) => (
            <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
              {t}
            </span>
          ))}
        </p>
        <div className="mt-4 flex items-start justify-between gap-3">
          <h1 className="text-title-1 leading-[1.3] font-bold tracking-[-0.02em] break-keep text-slate-900">
            나에게 맞는 직업을
            <br />
            알려드려요
          </h1>
          <Art name="assess" priority className="size-16 shrink-0" />
        </div>
        <p className="mt-3 text-body-1 break-keep text-slate-700">경력, 희망 조건, 성향을 바탕으로 지금 도전하기 좋은 직업과 준비할 것을 알려드려요.</p>
      </section>

      <section className="rounded-card bg-white p-6">
        <h2 className="text-title-3 font-semibold text-slate-900">지금까지 해 온 일을 골라 주세요</h2>
        <p className="mt-1 text-body-2 text-slate-700">어렵지 않아요. 해 온 일부터 고르면 돼요.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {QUICK.map((q) => (
            <button key={q.label} type="button" onClick={() => onStart(q.field)} className="flex h-15 items-center justify-center rounded-xl bg-baro-field px-2 text-body-1 font-semibold break-keep text-slate-900">
              {q.label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-card bg-white p-6">
        <h2 className="text-title-3 font-semibold text-slate-900">이렇게 진행돼요</h2>
        <ol className="mt-4 space-y-4">
          {STEPS.map((s, k) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-body-2 font-semibold text-white">{k + 1}</span>
              <span>
                <span className="block text-body-1 font-semibold text-slate-900">{s.title}</span>
                <span className="mt-0.5 block text-body-2 break-keep text-slate-700">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-card bg-white p-6">
        <h2 className="text-title-3 font-semibold text-slate-900">결과 예시</h2>
        <ul className="mt-3 divide-y divide-border">
          {EXAMPLE.map((e) => (
            <li key={e.name} className="flex items-center justify-between py-3.5">
              <span className="text-body-1 font-semibold text-slate-900">{e.name}</span>
              <span className={cn("rounded-md px-2 py-1 text-body-3 font-semibold", e.tag.startsWith("바로") ? "bg-slate-800 text-white" : "bg-baro-field text-slate-700")}>{e.tag}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 bg-baro-field/95 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur">
        <button type="button" onClick={() => onStart()} className="mx-auto flex h-14 w-full max-w-xl items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          직업진단 시작하기
          <ArrowRight className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** 오리 둘레에 단계마다 하나씩 떠오르는 그림과 자리, 오리 말풍선(12/9) */
const ORBIT: { art: ArtName; at: string }[] = [
  { art: "resume", at: "left-0 top-8" },
  { art: "assess", at: "right-0 top-6" },
  { art: "cert", at: "left-1 bottom-10" },
  { art: "briefcase", at: "right-1 bottom-12" },
];
const SAY = ["경력을 살펴보고 있어요", "성향에 맞는 직업을 고르는 중이에요", "자격과 공고를 확인하고 있어요", "거의 다 됐어요"];
const ANALYZE = ["답하신 경력을 정리하고 있어요", "AI가 성향에 맞는 직업을 고르고 있어요", "필요한 자격과 공고를 확인하고 있어요", "결과를 준비하고 있어요"];

function Quiz({ start, jump = false, onClose, onDone }: { start: Answers; jump?: boolean; onClose: () => void; onDone: (a: Answers) => void }) {
  // 빠른 고르기로 첫 답이 채워졌으면 둘째 문항부터
  const [i, setI] = useState(jump ? QUESTIONS.length : start.field && Object.keys(start).length === 1 ? 1 : 0);
  const [answers, setAnswers] = useState<Answers>(start);
  const [analyzing, setAnalyzing] = useState(-1);
  // 기본 12문항 뒤에 AI 맞춤 질문 2~3개(기본 답을 보고 정해진다)
  const all = [...QUESTIONS, ...aiQuestions(answers)];
  const q = all[i];
  const inGroup = all.filter((x) => x.group === q.group);
  const nth = inGroup.indexOf(q) + 1;
  const a = answers[q.id] ?? (q.kind === "multi" ? [] : "");
  const set = (v: string | string[]) => setAnswers((prev) => ({ ...prev, [q.id]: v }));
  const last = i === all.length - 1;
  const ai = q.group === AI_GROUP;

  useEffect(() => {
    if (analyzing < 0) return;
    if (analyzing > ANALYZE.length) return onDone(answers);
    const t = setTimeout(() => setAnalyzing((x) => x + 1), analyzing === ANALYZE.length ? 1100 : 900);
    return () => clearTimeout(t);
  }, [analyzing, answers, onDone]);

  if (analyzing >= 0) {
    // 12/9: 글자만 있으면 지루해서 오리가 찾아 주는 모습으로. 단계마다 둘레에 그림이 하나씩 떠오르고, 다 찾으면 가방 든 오리로 바뀐다
    const done = analyzing >= ANALYZE.length;
    const pct = Math.round((Math.min(analyzing, ANALYZE.length) / ANALYZE.length) * 100);
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white px-8" role="status" aria-live="polite">
        <div className="relative size-64">
          <span aria-hidden className="absolute inset-6 rounded-full bg-blue-50" />
          {ORBIT.map((p, k) =>
            k < analyzing ? (
              <span key={p.art} aria-hidden className={cn("zz-grow absolute flex size-14 items-center justify-center rounded-2xl bg-white shadow-[0_4px_14px_rgba(15,23,42,0.1)]", p.at)}>
                <Art name={p.art} className="zz-bob size-10" />
              </span>
            ) : null,
          )}
          <FinalDuck key={done ? "done" : "look"} stage={done ? 4 : 3} priority className={cn("absolute bottom-5 left-[calc(50%-5.5rem)] size-44", done && "zz-grow")} />
        </div>
        <p key={analyzing} className="zz-swap relative mt-1 rounded-2xl bg-slate-900 px-4 py-2.5 text-body-1 font-semibold break-keep text-white">
          <span aria-hidden className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-slate-900" />
          {done ? "다 찾았어요!" : SAY[analyzing]}
        </p>
        <div className="mt-8 w-full max-w-xs">
          <div className="flex items-baseline justify-between">
            <span className="text-body-2 font-semibold text-slate-900">맞는 직업을 찾고 있어요</span>
            <span className="text-body-2 font-semibold text-baro-blue">{pct}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <span className="zz-bar block h-full rounded-full bg-baro-blue" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <ul className="mt-6 w-full max-w-xs space-y-3">
          {ANALYZE.map((t, k) => (
            <li key={t} className={cn("flex items-center gap-3 text-body-2 break-keep transition-colors", k <= analyzing ? "font-semibold text-slate-900" : "text-slate-400")}>
              <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", k < analyzing ? "bg-baro-blue text-white" : "border border-slate-300")}>
                {k < analyzing && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
              </span>
              {t}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const optionClass = (on: boolean) => cn("flex min-h-15 w-full items-center gap-3 rounded-xl border px-4 text-left text-body-1", on ? "border-baro-blue bg-blue-50 font-semibold text-baro-blue" : "border-slate-300 font-medium text-slate-800");
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="직업진단">
      <div className="mx-auto w-full max-w-xl pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between px-2">
          <button type="button" aria-label="이전" onClick={() => (i ? setI(i - 1) : onClose())} className="flex size-12 items-center justify-center text-slate-800">
            <ChevronLeft className="size-6" aria-hidden />
          </button>
          <p className={cn("flex items-center gap-1 text-body-1 font-semibold", ai ? "text-baro-blue" : "text-slate-900")}>
            {ai && <Sparkles className="size-4" aria-hidden />}
            {GROUPS[q.group]}
          </p>
          <button type="button" aria-label="닫기" onClick={onClose} className="flex size-12 items-center justify-center text-slate-800">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <ol aria-hidden className="flex gap-1 px-5">
          {GROUPS.map((g, k) => {
            const n = all.filter((x) => x.group === k).length || 1;
            const done = k < q.group ? n : k === q.group ? nth : 0;
            return (
              <li key={g} className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                <span className="zz-bar block h-full rounded-full bg-baro-blue" style={{ width: `${(done / n) * 100}%` }} />
              </li>
            );
          })}
        </ol>
      </div>

      <div key={i} className="zz-swap mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-7 pb-6 [html[data-zz-big]_&]:pt-5">
        {ai && nth === 1 && (
          <p className="mb-6 flex items-start gap-2.5 rounded-xl bg-blue-50 px-4 py-3.5 text-body-2 break-keep text-slate-800">
            <Sparkles className="mt-0.5 size-5 shrink-0 text-baro-blue" aria-hidden />
            <span>
              <b className="font-semibold text-slate-900">거의 다 왔어요.</b> 답하신 내용을 보고 AI가 {inGroup.length}가지만 더 여쭤볼게요. 결과가 더 정확해져요.
            </span>
          </p>
        )}
        <p className="text-body-2 font-medium text-slate-600">
          {nth}/{inGroup.length}
        </p>
        <h2 className="mt-1 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{q.title}</h2>
        {q.help && <p className="mt-2 text-body-2 break-keep text-slate-700">{q.help}</p>}
        <div className="mt-6">
          {q.kind === "single" && (
            <div className={cn(q.options!.length > 6 ? "grid grid-cols-2 gap-2" : "space-y-2")}>
              {q.options!.map((o) => (
                <button key={o} type="button" aria-pressed={a === o} onClick={() => set(o)} className={optionClass(a === o)}>
                  <span className="flex-1 break-keep">{o}</span>
                  {a === o && <Check className="size-5 shrink-0 text-baro-blue" strokeWidth={2.8} aria-hidden />}
                </button>
              ))}
            </div>
          )}
          {q.kind === "multi" && (
            <div className="space-y-2">
              {[...q.options!, q.none!].map((o) => {
                const list = a as string[];
                const on = list.includes(o);
                const toggle = () => set(o === q.none ? [o] : on ? list.filter((x) => x !== o) : [...list.filter((x) => x !== q.none), o]);
                return (
                  <button key={o} type="button" aria-pressed={on} onClick={toggle} className={cn(optionClass(on), o === q.none && "mt-4")}>
                    <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on ? "border-baro-blue bg-baro-blue text-white" : "border-slate-300")}>
                      {on && <Check className="size-4" aria-hidden />}
                    </span>
                    <span className="flex-1 break-keep">{o}</span>
                  </button>
                );
              })}
            </div>
          )}
          {q.kind === "scale" && (
            <>
              {/* 12/9: 숫자만으로는 감이 덜 와서, 양 끝 뜻을 위에 크게 · 칸은 크게 · 고른 칸은 파랑 */}
              <p className="flex justify-between gap-4 text-body-1 font-semibold break-keep text-slate-800">
                <span>← {q.ends![0]}</span>
                <span className="text-right">{q.ends![1]} →</span>
              </p>
              <div className="mt-3 grid grid-cols-5 gap-2">
                {["1", "2", "3", "4", "5"].map((o, k) => (
                  <button key={o} type="button" aria-pressed={a === o} aria-label={`${o}점${k === 0 ? ` ${q.ends![0]}` : k === 4 ? ` ${q.ends![1]}` : ""}`} onClick={() => set(o)} className={cn(optionClass(a === o), "min-h-16 justify-center px-0")}>
                    <span className="text-title-3 leading-none">{o}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={Array.isArray(a) ? !a.length : !a}
          onClick={() => (last ? setAnalyzing(0) : setI(i + 1))}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {last ? "결과 확인하기" : "다음"}
        </button>
      </div>
    </div>
  );
}

function Result({ answers, isNew, jobs, onRestart }: { answers: Answers; isNew: boolean; jobs: Row[]; onRestart: () => void }) {
  const { ready, later } = analyze(answers);
  const wish = useStoredWish();
  // 공고 수는 고른 동네(회원은 영통구, 손님은 첫 설정에서 고른 곳, 없으면 수원시 전체)
  const district = wish?.d ?? (isNew ? null : "영통구");
  const where = district ?? CITY;
  const count = (o: Occ, d = district) => jobs.filter((j) => (o.q ? j.title.includes(o.q) : j.category === o.cat) && (!d || j.district === d)).length;
  const list = (o: Occ, d = district) => `/zz-home/final/jobs?${new URLSearchParams({ ...(isNew ? { who: "new" } : {}), d: d ?? "all", ...(o.q ? { q: o.q } : { c: o.cat }), s: "rec" })}`;
  const top = ready[0];
  const sum = summary(answers, top.o);
  // 2위부터는 접어 두고 눌러서 펼친다(앱과 같게). 1위는 펼친 채
  const [open, setOpen] = useState<string | null>(top.o.id);
  const [alarm, setAlarm] = useState<string[]>([]);
  const resumeHref = isNew ? "/resume" : "/zz-home/final/resume";

  return (
    <div className="zz-swap space-y-5 px-5 pb-10 [html[data-zz-big]_&]:space-y-3">
      {/* 맨 위(12/9): 앱의 긴 문단 대신 결론 한 줄 + AI 요약 두 문장 + 강점 칩 */}
      <section className="rounded-card bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body-2 font-medium text-baro-blue">{isNew ? "진단 결과" : "김영희님의 진단 결과"}</p>
            <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
              지금 가장 잘 맞는 일은
              <br />
              <span className="text-baro-blue">{top.o.name}</span>예요
            </h1>
          </div>
          <span className="flex size-18 shrink-0 items-center justify-center rounded-full bg-blue-50">
            <Art name="assess" priority className="size-13" />
          </span>
        </div>
        <div className="mt-5 rounded-xl bg-baro-field px-4 py-4">
          <p className="flex items-center gap-1 text-body-3 font-semibold text-baro-blue">
            <Sparkles className="size-4" aria-hidden />
            AI 요약
          </p>
          <p className="mt-1.5 text-body-1 break-keep text-slate-800">{sum.text}</p>
          {sum.chips.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {sum.chips.map((c) => (
                <li key={c} className="rounded-full bg-white px-3 py-1 text-body-3 font-semibold text-slate-800">
                  {c}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section>
        <h2 className="px-1 text-title-3 font-semibold text-slate-900">지금 바로 지원할 수 있는 직업</h2>
        <p className="mt-0.5 px-1 text-body-2 text-slate-700">지금 조건 그대로 도전할 수 있어요.</p>
        <ul className="mt-3 space-y-3">
          {ready.map(({ o, s, why }, k) => {
            const n = count(o);
            const t = fitTone(s);
            const shown = open === o.id;
            const care = consider(o, answers);
            return (
              <li key={o.id} className="rounded-card bg-white">
                <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : o.id)} className="flex w-full items-center gap-3 p-5 text-left">
                  <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                    <CategoryIcon id={o.cat} className="size-8" />
                    <span className={cn("absolute -top-1.5 -left-1.5 flex size-6 items-center justify-center rounded-full text-body-3 font-bold ring-2 ring-white", k === 0 ? "bg-baro-blue text-white" : "bg-slate-200 text-slate-700")}>{k + 1}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-semibold text-slate-900">{o.name}</span>
                    <span className={cn("mt-1 inline-flex rounded-full px-2.5 py-0.5 text-body-3 font-semibold", t.pill)}>{fitLabel(s)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cn("block text-title-2 leading-none font-extrabold", t.num)}>{s}</span>
                    <span className="mt-1 block text-caption-1 font-medium text-slate-600">적합도</span>
                  </span>
                  <ChevronDown className={cn("size-5 shrink-0 text-slate-400 transition-transform duration-300", shown && "rotate-180")} aria-hidden />
                </button>
                <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", shown ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!shown}>
                  <div className="min-h-0 overflow-hidden"><div className="px-5 pb-5">
                    {why.length > 0 && (
                      <div className="rounded-xl bg-blue-50/70 px-4 py-3">
                        <p className="flex items-center gap-1.5 text-body-2 font-semibold text-slate-900">
                          <Sparkles className="size-4 shrink-0 text-baro-blue" aria-hidden />왜 추천되었나요
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {why.map((w) => (
                            <li key={w} className="flex items-center gap-2 text-body-2 text-slate-800">
                              <Check className="size-4 shrink-0 text-baro-blue" strokeWidth={2.8} aria-hidden />
                              {w}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {/* 걸리는 점이 있을 때만(12/9). "걸리는 점이 없어요" 같은 빈 칸은 안 보인다 */}
                    {care.length > 0 && (
                      <div className="mt-2 rounded-xl bg-amber-50/80 px-4 py-3">
                        <p className="flex items-center gap-1.5 text-body-2 font-semibold text-amber-800">
                          <Info className="size-4 shrink-0" aria-hidden />
                          미리 알아 두세요
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {care.map((c) => (
                            <li key={c} className="text-body-2 break-keep text-slate-800">
                              {c}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {n ? (
                      <Link href={list(o)} className={cn("mt-4 flex h-12 items-center justify-center gap-1 rounded-xl text-body-1 font-semibold", k === 0 ? "bg-baro-blue text-white" : "bg-slate-100 text-slate-900")}>
                        {where} 공고 {n}건 보기
                        <ChevronRight className="size-5" aria-hidden />
                      </Link>
                    ) : (
                      // 공고가 없을 때 막다른 길 대신(12/9): 넓혀 보기 · 새 공고 알림
                      <div className="mt-4 rounded-xl border border-slate-200 px-4 py-4">
                        <p className="flex items-center gap-1.5 text-body-2 break-keep text-slate-700">
                          <MapPin className="size-4 shrink-0 text-slate-500" aria-hidden />
                          {where}에는 지금 {o.name} 공고가 없어요.
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <Link href={list(o, null)} className="flex h-12 items-center justify-center rounded-xl bg-slate-100 text-body-2 font-semibold break-keep text-slate-900">
                            {CITY} 전체 {count(o, null)}건
                          </Link>
                          <button
                            type="button"
                            aria-pressed={alarm.includes(o.id)}
                            onClick={() => setAlarm(alarm.includes(o.id) ? alarm.filter((x) => x !== o.id) : [...alarm, o.id])}
                            className={cn("flex h-12 items-center justify-center gap-1 rounded-xl border text-body-2 font-semibold", alarm.includes(o.id) ? "border-baro-blue bg-blue-50 text-baro-blue" : "border-slate-300 text-slate-800")}
                          >
                            {alarm.includes(o.id) ? <Check className="size-4" strokeWidth={2.8} aria-hidden /> : <Bell className="size-4" aria-hidden />}
                            {alarm.includes(o.id) ? "알림 켰어요" : "새 공고 알림"}
                          </button>
                        </div>
                      </div>
                    )}
                    {k === 0 && (
                      <Link href={resumeHref} className="mt-2 flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-body-1 font-semibold text-slate-800">
                        <FileEdit className="size-5" aria-hidden />
                        {o.name} 이력서 쓰기
                      </Link>
                    )}
                  </div></div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {later.length > 0 && (
        <section>
          <h2 className="px-1 text-title-3 font-semibold text-slate-900">준비하면 열리는 직업</h2>
          <p className="mt-0.5 px-1 text-body-2 text-slate-700">자격을 따면 도전할 수 있어요.</p>
          <ul className="mt-3 space-y-3">
            {/* 12/9: 점수 대신 필요한 자격과 걸리는 기간을 앞에(앱에서 "성향 적합도 92"가 위 직업보다 높아 헷갈렸다) */}
            {later.map(({ o }) => (
              <li key={o.id} className="rounded-card bg-white p-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                    <CategoryIcon id={o.cat} className="size-8" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-semibold text-slate-900">{o.name}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-700">
                      <b className="font-semibold text-slate-900">{o.cert}</b> 자격이 있으면 돼요
                    </span>
                  </span>
                </div>
                {o.course && (
                  <div className="mt-4 flex items-center gap-3 rounded-xl bg-emerald-50/70 px-4 py-3">
                    <GraduationCap className="size-6 shrink-0 text-emerald-600" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-2 font-semibold break-keep text-slate-900">{o.course.name}</span>
                      <span className="block text-body-3 text-slate-600">
                        {o.course.org} · <b className="font-semibold text-emerald-700">{o.course.time}</b>
                      </span>
                    </span>
                  </div>
                )}
                {!isNew && o.course && ["한평생직업훈련", "한평생원격교육원"].includes(o.course.org) && (
                  <p className="mt-2 text-body-2 break-keep text-slate-700">모은 교육포인트로 수강료를 낼 수 있어요.</p>
                )}
                <Link href={`/zz-home/final/consulting?${new URLSearchParams({ ...(isNew ? { who: "new" } : {}), about: o.cert ?? o.name })}`} className="mt-4 flex h-12 items-center justify-center rounded-xl border border-slate-300 text-body-1 font-semibold text-slate-900">
                  준비 방법 상담받기
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-card bg-white p-5">
        <h2 className="text-title-3 font-semibold text-slate-900">이제 이렇게 해 보세요</h2>
        <ul className="mt-2 divide-y divide-border">
          <NextRow href={list(top.o)} icon={<CategoryIcon id={top.o.cat} className="size-6" />} title={`${top.o.name} 공고 보기`} sub={`${where} ${count(top.o)}건`} />
          <NextRow href={resumeHref} icon={<FileEdit className="size-5 text-slate-700" aria-hidden />} title="이 직업으로 이력서 쓰기" sub="내 정보를 불러와 빠르게 시작해요" />
          <NextRow href="/consulting" icon={<Headphones className="size-5 text-slate-700" aria-hidden />} title="1:1 취업 상담 받기" sub="상담사가 같이 준비해 드려요" />
        </ul>
      </section>

      {isNew && (
        <section className="rounded-card bg-white p-5">
          <p className="text-body-1 font-semibold break-keep text-slate-900">회원가입하면 이 결과를 저장하고 1:1 상담을 받을 수 있어요.</p>
          <Link href="/signup" className="mt-4 flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            회원가입하고 저장하기
          </Link>
        </section>
      )}

      <button type="button" onClick={onRestart} className="flex h-13 w-full items-center justify-center gap-1.5 text-body-1 font-medium text-slate-700">
        <RotateCcw className="size-5" aria-hidden />
        다시 진단하기
      </button>
      {/* 주의 문구는 결과보다 먼저 두지 않고 맨 아래에(12/9) */}
      <p className="px-2 text-center text-body-3 break-keep text-slate-500">추천 결과는 취업을 약속하는 것이 아니라, 답하신 성향과 조건을 바탕으로 한 참고 정보예요.</p>
    </div>
  );
}

function NextRow({ href, icon, title, sub }: { href: string; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
          <span className="block text-body-2 text-slate-600">{sub}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
      </Link>
    </li>
  );
}
