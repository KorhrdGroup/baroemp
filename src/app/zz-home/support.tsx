"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, ExternalLink, Star, X } from "lucide-react";
import { resolveOrganizationLogo } from "@/lib/support/organization-logo";
import { cn } from "@/lib/utils";
import { mockSupportPrograms } from "@/mocks/support-programs.mock";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_ELIGIBILITY_GRADE_LABELS, type SupportEligibilityGrade } from "@/types";
import { BackButton } from "./detail";
import { Art } from "./duck";
import { askLogin } from "./guest";
import { TabBar } from "./parts";

/** 적합 등급 표시. 사이트는 초록 · 파랑 · 주황 · 회색을 쓰지만, 앱은 고워크처럼 파랑 하나만(12/7): 높은 가능성만 파랑, 나머지는 회색 */
const GRADE: Record<SupportEligibilityGrade, string> = {
  HIGH: "bg-baro-blue-50 text-baro-blue-600",
  MEDIUM: "bg-baro-field text-slate-700",
  CHECK_REQUIRED: "bg-baro-field text-slate-700",
  LOW: "bg-baro-field text-slate-500",
};

/*
  확정안 지원금 탭(12/7). 웹사이트 지원금 찾기(/support · features/support)를 앱 모양으로 옮겼다.
  - 회원: 지원금 찾기를 이미 마친 사람(다음 할 일 3단계 완료)이라 결과부터. "조건 바꿔서 다시 찾기"로 질문을 다시 거친다
  - 로그인 전: 소개 화면. 시작하면 로그인 시트(웹사이트도 시작할 때 로그인)
  - 질문 열 개 · 세 묶음(기본 정보 · 취업 현황 · 교육·지원 의향)과 등급 넷은 웹사이트와 같다. 결과는 예시(mocks/support-programs)
  - 사업주 대상 제도(support-003)는 웹사이트처럼 뺀다
*/
type Program = (typeof mockSupportPrograms)[number];

/** 예시 회원의 결과. 등급 · 맞는 조건 · 확인할 조건(웹사이트 카드 "○○ 조건이 맞아요", 상세 "내 조건과 비교"). */
const MATCH: Record<string, { grade: SupportEligibilityGrade; ok: string[]; check: string[] }> = {
  "support-001": { grade: "HIGH", ok: ["나이", "취업 상태", "전국 대상"], check: ["가구 소득"] },
  "support-002": { grade: "HIGH", ok: ["취업 상태", "교육 의향", "전국 대상"], check: [] },
  "support-006": { grade: "MEDIUM", ok: ["나이", "전국 대상"], check: ["참여 기업"] },
  "support-004": { grade: "CHECK_REQUIRED", ok: ["교육 의향"], check: ["경력 조건", "나이"] },
  "support-005": { grade: "CHECK_REQUIRED", ok: ["취업 상태"], check: ["지역"] },
};
const GRADES: SupportEligibilityGrade[] = ["HIGH", "MEDIUM", "CHECK_REQUIRED"];
const ORDER = Object.keys(MATCH);
const PROGRAMS = ORDER.map((id) => mockSupportPrograms.find((p) => p.id === id)).filter((p): p is Program => Boolean(p));
const regionLabel = (p: Program) => (p.regionScope === "national" ? "전국" : p.regionScope === "seoul" ? "서울" : "지역");
/** 웹사이트 화면의 "12.07 기준 지원제도 690개"(그날 DB 수). 시안은 예시 수. */
const TOTAL = 690;
const asOf = () => new Date().toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit" }).replace(/\.\s?/g, ".").replace(/\.$/, "");

/** 기관 로고(중앙부처만), 없으면 글자. */
function OrgMark({ org, className }: { org: string; className?: string }) {
  const logo = resolveOrganizationLogo(org);
  return logo ? (
    <Image src={logo} alt={org} width={96} height={24} className={cn("h-6 w-auto self-start", className)} />
  ) : (
    <span className={cn("text-body-3 font-semibold text-slate-700", className)}>{org}</span>
  );
}

/* 금액 글에서 핵심만 파랗게(홈 지원금 카드 · 웹사이트 support-bento 와 같은 규칙) */
const KEY_PART = /(\d[\d,]*만원|전액|무료)/;
function AmountText({ amount }: { amount: string }) {
  const [before, key, after] = amount.split(KEY_PART);
  if (key === undefined) return amount;
  return (
    <>
      {before}
      <span className="text-atomic-blue-600">{key}</span>
      {after}
    </>
  );
}

function GradeBadge({ grade }: { grade: SupportEligibilityGrade }) {
  return <span className={cn("rounded-md px-2 py-1 text-body-3 font-semibold", GRADE[grade])}>{SUPPORT_ELIGIBILITY_GRADE_LABELS[grade]}</span>;
}

/** 찜(별, 공고 찜과 같은 모양). large = 상세 아래 단추(공고 상세 찜 단추와 같은 24px 별). 시안이라 화면 안에서만 켜고 끈다. 로그인 전이면 로그인 시트. */
function SaveSupport({ className, large = false }: { className?: string; large?: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <button
      type="button"
      onClick={() => !askLogin("save") && setOn((x) => !x)}
      aria-label={on ? "찜 취소" : "찜하기"}
      aria-pressed={on}
      className={cn("flex size-11 items-center justify-center rounded-full", className)}
    >
      <span className={cn("flex size-8 items-center justify-center rounded-full border", on ? "border-baro-blue-100 bg-baro-blue-50 text-baro-blue" : "border-border bg-white text-slate-400")}>
        <Star className={cn(large ? "size-6" : "size-[18px]", on && "zz-pop fill-current")} aria-hidden />
      </span>
    </button>
  );
}

/** 지원제도 카드: 기관 · 지역 / 제목 / 금액 / 맞는 조건 / 등급 · 신청기간. 등급이 없으면(로그인 전 예시) 조건 줄도 없다. */
function ProgramCard({ p, isNew, graded }: { p: Program; isNew: boolean; graded: boolean }) {
  const m = MATCH[p.id];
  return (
    <li className="relative">
      <Link href={`/zz-home/final/support/${p.id}${isNew ? "?who=new" : ""}`} className="block rounded-card bg-white p-5">
        <span className="flex items-center gap-2 pr-10 text-body-3 text-slate-600">
          <OrgMark org={p.organization ?? ""} />
          <span aria-hidden>·</span>
          {regionLabel(p)}
        </span>
        <span className="mt-2.5 block text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{p.title}</span>
        <span className="mt-1 block text-title-3 font-semibold text-slate-900">
          <AmountText amount={p.supportAmountText ?? ""} />
        </span>
        {graded && m && (
          <>
            <span className="mt-2 flex items-start gap-1.5 text-body-2 break-keep text-slate-700">
              <Check className="mt-1 size-4 shrink-0 text-slate-500" aria-hidden />
              {m.ok.join(" · ")} 조건이 맞아요
            </span>
            <span className="mt-3 flex items-center justify-between gap-3">
              <GradeBadge grade={m.grade} />
              <span className="text-body-3 text-slate-600">{p.applicationPeriod?.includes("~") ? "12.31 마감" : (p.applicationPeriod ?? "상시")}</span>
            </span>
          </>
        )}
      </Link>
      <SaveSupport className="absolute top-3 right-2" />
    </li>
  );
}

function Header({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-16 items-center pr-2 pl-5">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">{title}</h1>
      </div>
    </header>
  );
}

export function SupportHome({ isNew }: { isNew: boolean }) {
  const [quiz, setQuiz] = useState(false);
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <Header title="지원금" />
      {isNew ? <SupportIntro /> : <SupportResult onRestart={() => setQuiz(true)} />}
      <TabBar v="final" isNew={isNew} current="지원금" />
      {quiz && <SupportQuiz onClose={() => setQuiz(false)} />}
    </div>
  );
}

/** 회원: 결과. 웹사이트 결과 화면(머리 · 등급 고르기 · 분야별 묶음)을 카드로. */
function SupportResult({ onRestart }: { onRestart: () => void }) {
  const [grade, setGrade] = useState<SupportEligibilityGrade | "all">("all");
  // 고른 알약의 진한 테두리가 좌우로 미끄러지게(12/7, 일자리 정렬과 같은 느낌). 알약 너비가 제각각이라 재서 옮긴다
  const pillsRef = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = pillsRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el) setMark({ x: el.offsetLeft, w: el.offsetWidth });
  }, [grade]);
  const count = (g: SupportEligibilityGrade) => PROGRAMS.filter((p) => MATCH[p.id].grade === g).length;
  const shown = PROGRAMS.filter((p) => grade === "all" || MATCH[p.id].grade === grade);
  const groups = Object.keys(SUPPORT_CATEGORY_LABELS)
    .map((c) => ({ c, items: shown.filter((p) => p.category === c) }))
    .filter((g) => g.items.length)
    .sort((a, b) => b.items.length - a.items.length);
  return (
    <div className="space-y-4 px-5 pb-6">
      {/* 고워크 홈 카드처럼(12/7): 위 작은 파란 글씨(무엇) · 아래 굵은 두 줄 · 오른쪽 3D 그림 */}
      <section className="rounded-card bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body-3 font-semibold text-baro-blue-600">
              {asOf()} 기준 · {TOTAL}개 가운데 찾았어요
            </p>
            <h2 className="mt-1 text-title-3 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
              김영희님이 받을 가능성 높은
              <br />
              지원제도 <span className="text-atomic-blue-600">{count("HIGH")}개</span>를 찾았어요
            </h2>
          </div>
          <Art name="pouch" priority className="size-20 shrink-0" />
        </div>
        <ul className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-baro-field py-3">
          {GRADES.map((g) => (
            <li key={g} className="text-center">
              <span className="block text-body-3 text-slate-600">{SUPPORT_ELIGIBILITY_GRADE_LABELS[g]}</span>
              <span className="mt-0.5 block text-title-3 font-semibold text-slate-900">{count(g)}개</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-body-3 break-keep text-slate-600">입력하신 조건 기준의 참고 정보예요. 최종 신청 가능 여부는 각 운영기관에서 확인해 주세요.</p>
        <button type="button" onClick={onRestart} className="mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800">
          조건 바꿔서 다시 찾기
        </button>
      </section>

      <div ref={pillsRef} className="scrollbar-hidden relative -mx-5 flex gap-2 overflow-x-auto px-5">
        {mark && (
          <span
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 h-10 rounded-full border border-slate-800 transition-[translate,width] duration-300 ease-out motion-reduce:transition-none"
            style={{ translate: `${mark.x}px 0`, width: mark.w }}
          />
        )}
        {(["all", ...GRADES] as const).map((g) => {
          const on = g === grade;
          const n = g === "all" ? PROGRAMS.length : count(g);
          return (
            <button
              key={g}
              type="button"
              aria-pressed={on}
              onClick={() => setGrade(g)}
              className={cn("h-10 shrink-0 rounded-full border border-slate-300 bg-white px-4 text-body-2 whitespace-nowrap transition-colors duration-300", on ? "font-semibold text-slate-900" : "font-medium text-slate-700", !mark && on && "border-slate-800")}
            >
              {g === "all" ? "전체" : SUPPORT_ELIGIBILITY_GRADE_LABELS[g]} {n}
            </button>
          );
        })}
      </div>

      {groups.map(({ c, items }) => (
        <section key={c} className="zz-swap">
          <h3 className="px-1 pb-2 text-body-1 font-semibold text-slate-900">
            {SUPPORT_CATEGORY_LABELS[c]} <span className="font-medium text-slate-600">{items.length}</span>
          </h3>
          <ul className="space-y-3">
            {items.map((p) => (
              <ProgramCard key={p.id} p={p} isNew={false} graded />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const HOW = [
  { title: "내 상황 고르기", why: "나이 · 사는 곳 · 일하는 상태를 골라요" },
  { title: "맞는 제도 찾기", why: "정부 · 지자체 지원제도 가운데 맞는 것을 찾아요" },
  { title: "신청 방법 확인", why: "받을 가능성과 신청 방법 · 서류를 알려 드려요" },
];

/** 로그인 전: 소개. 시작은 로그인 시트. 예시 카드는 상세까지 열린다. */
function SupportIntro() {
  return (
    <div className="space-y-4 px-5 pb-6">
      {/* 고워크 홈 카드처럼(12/7): 위 작은 파란 글씨 · 굵은 두 줄 · 오른쪽 3D 그림 · 큰 단추 */}
      <section className="rounded-card bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body-3 font-semibold text-baro-blue-600">무료 · 2~3분이면 끝나요</p>
            <h2 className="mt-1 text-title-3 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
              놓치고 있는 취업 · 교육
              <br />
              혜택을 찾아 드려요
            </h2>
            <p className="mt-1.5 text-body-2 break-keep text-slate-600">
              지원제도 {TOTAL}개 가운데 맞는 것만 골라요
            </p>
          </div>
          <Art name="pouch" priority className="size-20 shrink-0" />
        </div>
        <button type="button" onClick={() => askLogin("support")} className="mt-4 flex h-14 w-full items-center justify-center gap-1 rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          지원금 찾기
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </section>

      <section className="rounded-card bg-white p-6">
        <h3 className="text-title-3 font-semibold text-slate-900">이렇게 진행돼요</h3>
        <ol className="mt-4 space-y-4">
          {HOW.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-2 font-semibold text-slate-800">{i + 1}</span>
              <span>
                <span className="block text-body-1 font-semibold text-slate-900">{s.title}</span>
                <span className="block text-body-2 break-keep text-slate-700">{s.why}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h3 className="px-1 pb-2 text-body-1 font-semibold text-slate-900">분야별 지원제도 예시</h3>
        <ul className="space-y-3">
          {PROGRAMS.slice(0, 3).map((p) => (
            <ProgramCard key={p.id} p={p} isNew graded={false} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/* 질문(웹사이트 support-flow STEPS 와 같은 열 개 · 세 묶음). 회원은 지난번 답을 미리 골라 둔다(예시). */
type Q = { group: number; title: string; help?: string; kind: "single" | "multi" | "grid" | "year" | "scale"; options?: string[]; none?: string; prev: string | string[] };
const GROUPS = ["기본 정보", "취업 현황", "교육·지원 의향"];
const REGIONS = ["서울", "경기", "인천", "강원", "충북", "충남", "대전", "세종", "전북", "전남", "광주", "경북", "경남", "대구", "울산", "부산", "제주"];
const QUESTIONS: Q[] = [
  { group: 0, kind: "year", title: "출생연도를 알려주세요", help: "연령 조건이 있는 제도를 정확히 찾아 드리기 위해 필요해요.", prev: "1962" },
  { group: 0, kind: "grid", title: "거주지역이 어디인가요?", options: REGIONS, prev: "경기" },
  { group: 0, kind: "multi", title: "해당되는 항목이 있나요?", help: "우선지원 대상 제도를 안내하는 데만 써요. 여러 개를 고를 수 있어요.", options: ["한부모 가정이에요", "본인 또는 가족에게 장애가 있어요", "기초생활수급 · 차상위 가구예요", "국가유공자 · 보훈 대상이에요"], none: "해당사항 없어요", prev: ["해당사항 없어요"] },
  { group: 1, kind: "single", title: "현재 취업 상태는 어떤가요?", options: ["재직 중", "구직 중", "경력단절", "퇴직 예정", "은퇴 후 재취업 준비"], prev: "구직 중" },
  { group: 1, kind: "single", title: "최근 3년 안에 고용보험에 가입된 적이 있나요?", help: "실업급여 · 국민취업지원제도 등 받을 수 있는 제도가 달라져요.", options: ["네, 다닌 적 있어요", "아니요, 없어요", "잘 모르겠어요"], prev: "네, 다닌 적 있어요" },
  { group: 1, kind: "single", title: "가구 소득 수준을 대략 골라 주세요", help: "정확하지 않아도 괜찮아요. 소득 조건이 있는 제도는 \"확인 필요\"로 알려 드려요.", options: ["낮은 편이에요", "보통이에요", "높은 편이에요", "잘 모르겠어요"], prev: "보통이에요" },
  { group: 1, kind: "single", title: "언제부터 일하고 싶으세요?", options: ["바로", "1개월 안에", "3개월 안에", "6개월 안에", "아직 정하지 않았어요"], prev: "1개월 안에" },
  { group: 1, kind: "single", title: "일을 쉰 기간이 있나요?", options: ["있어요", "없어요"], prev: "없어요" },
  { group: 2, kind: "scale", title: "직업훈련 · 교육에 참여할 생각이 있나요?", help: "훈련 지원 제도를 안내하는 데 써요.", prev: "4" },
  { group: 2, kind: "single", title: "정부 · 지자체 지원제도를 활용할 생각이 있나요?", help: "참고로만 쓰고, 맞는 정도 계산에는 넣지 않아요.", options: ["네, 적극 활용하고 싶어요", "아니요, 참고만 할게요"], prev: "네, 적극 활용하고 싶어요" },
];
const ANALYZE = ["입력하신 조건을 정리하고 있어요", "조건에 맞는 지원제도를 찾고 있어요", "자격 요건을 확인하고 있어요", "결과를 준비하고 있어요"];

/** 질문 화면(화면 전체). 위에 묶음 세 칸 진행 막대, 아래 큰 다음 단추. 마지막엔 찾는 중 화면을 지나 결과로 돌아온다. */
function SupportQuiz({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(string | string[])[]>(() => QUESTIONS.map((q) => q.prev));
  const [analyzing, setAnalyzing] = useState(-1);
  const q = QUESTIONS[i];
  const inGroup = QUESTIONS.filter((x) => x.group === q.group);
  const nth = inGroup.indexOf(q) + 1;
  const a = answers[i];
  const set = (v: string | string[]) => setAnswers((all) => all.map((x, k) => (k === i ? v : x)));
  const last = i === QUESTIONS.length - 1;

  useEffect(() => {
    if (analyzing < 0) return;
    if (analyzing >= ANALYZE.length) {
      onClose();
      window.scrollTo({ top: 0 });
      return;
    }
    const t = setTimeout(() => setAnalyzing((x) => x + 1), 700);
    return () => clearTimeout(t);
  }, [analyzing, onClose]);

  if (analyzing >= 0)
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white px-8">
        <h2 className="text-title-2 font-bold text-slate-900">지원제도를 찾고 있어요</h2>
        <ul className="mt-8 w-full max-w-xs space-y-4">
          {ANALYZE.map((t, k) => (
            <li key={t} className={cn("flex items-center gap-3 text-body-1 transition-colors", k < analyzing ? "text-slate-900" : k === analyzing ? "font-semibold text-slate-900" : "text-slate-400")}>
              <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full", k < analyzing ? "bg-slate-800 text-white" : "border border-slate-300")}>
                {k < analyzing && <Check className="size-4" aria-hidden />}
              </span>
              {t}
            </li>
          ))}
        </ul>
      </div>
    );

  const optionClass = (on: boolean) => cn("flex min-h-15 w-full items-center gap-3 rounded-xl border px-4 text-left text-body-1", on ? "border-slate-800 bg-white font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-800");
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="지원금 찾기">
      <div className="mx-auto w-full max-w-xl pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between px-2">
          <button type="button" aria-label="이전" onClick={() => (i ? setI(i - 1) : onClose())} className="flex size-12 items-center justify-center text-slate-800">
            <ChevronLeft className="size-6" aria-hidden />
          </button>
          <p className="text-body-1 font-semibold text-slate-900">{GROUPS[q.group]}</p>
          <button type="button" aria-label="닫기" onClick={onClose} className="flex size-12 items-center justify-center text-slate-800">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <ol aria-hidden className="flex gap-1 px-5">
          {GROUPS.map((g, k) => {
            const n = QUESTIONS.filter((x) => x.group === k).length;
            const done = k < q.group ? n : k === q.group ? nth : 0;
            return (
              <li key={g} className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                <span className="zz-bar block h-full rounded-full bg-slate-800" style={{ width: `${(done / n) * 100}%` }} />
              </li>
            );
          })}
        </ol>
      </div>

      <div key={i} className="zz-swap mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-7 pb-6">
        <p className="text-body-2 font-medium text-slate-600">
          {nth}/{inGroup.length}
        </p>
        <h2 className="mt-1 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{q.title}</h2>
        {q.help && <p className="mt-2 text-body-2 break-keep text-slate-700">{q.help}</p>}
        <div className="mt-6">
          {q.kind === "year" && (
            <>
              <select value={a as string} onChange={(e) => set(e.target.value)} className="h-15 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 font-medium text-slate-900">
                {Array.from({ length: 41 }, (_, k) => String(1950 + k)).map((y) => (
                  <option key={y} value={y}>
                    {y}년생
                  </option>
                ))}
              </select>
              <p className="mt-3 text-body-2 text-slate-700">만 {new Date().getFullYear() - Number(a) - 1}세 기준으로 연령 조건을 확인해 드려요.</p>
            </>
          )}
          {q.kind === "grid" && (
            <div className="grid grid-cols-3 gap-2">
              {q.options!.map((o) => (
                <button key={o} type="button" aria-pressed={a === o} onClick={() => set(o)} className={cn(optionClass(a === o), "justify-center px-0")}>
                  {o}
                </button>
              ))}
            </div>
          )}
          {q.kind === "single" && (
            <div className="space-y-2">
              {q.options!.map((o) => (
                <button key={o} type="button" aria-pressed={a === o} onClick={() => set(o)} className={optionClass(a === o)}>
                  <span className="flex-1">{o}</span>
                  {a === o && <Check className="size-5 text-slate-900" aria-hidden />}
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
                    <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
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
              <div className="grid grid-cols-5 gap-2">
                {["1", "2", "3", "4", "5"].map((o) => (
                  <button key={o} type="button" aria-pressed={a === o} onClick={() => set(o)} className={cn(optionClass(a === o), "justify-center px-0")}>
                    {o}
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

/** 지원제도 상세. 웹사이트 상세의 지원 요강 · 필요서류 · 내 조건과 비교 · 사업 상세를 위아래로, 아래에 찜 · 공식 신청페이지. */
export function SupportDetail({ id, isNew }: { id: string; isNew: boolean }) {
  const p = mockSupportPrograms.find((x) => x.id === id) ?? PROGRAMS[0];
  const m = MATCH[p.id];
  const rows = [
    ["지원대상", p.targetDescription],
    ["지역", regionLabel(p)],
    ["지원내용", p.benefitDescription],
    ["신청기간", p.applicationPeriod],
    ["신청방법", p.applicationMethod],
    ["문의처", p.contact],
  ].filter((r): r is [string, string] => Boolean(r[1]));
  return (
    <div className="zz-detail mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center bg-white pt-[env(safe-area-inset-top)]">
        <BackButton fallback={`/zz-home/final/support${isNew ? "?who=new" : ""}`} label="지원금" />
      </header>
      <section className="bg-white px-5 pt-3 pb-6">
        <span className="flex items-center gap-2 text-body-3 text-slate-600">
          <OrgMark org={p.organization ?? ""} />
          {p.departmentName && <span>{p.departmentName}</span>}
        </span>
        <h1 className="mt-3 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{p.title}</h1>
        <p className="mt-2 text-title-2 font-bold tracking-[-0.02em] text-slate-900">
          <AmountText amount={p.supportAmountText ?? ""} />
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">{SUPPORT_CATEGORY_LABELS[p.category] ?? "기타"}</span>
          {!isNew && m && <GradeBadge grade={m.grade} />}
        </p>
      </section>

      <div className="mt-2 space-y-2 pb-4">
        <section className="bg-white px-5 py-6">
          <h2 className="text-title-3 font-semibold text-slate-900">내 조건과 비교</h2>
          {!isNew && m ? (
            <ul className="mt-4 space-y-2">
              {m.ok.map((t) => (
                <li key={t} className="flex items-center gap-2 text-body-1 text-slate-800">
                  <Check className="size-5 text-baro-blue-600" aria-hidden />
                  {t} <span className="text-body-2 text-slate-600">충족</span>
                </li>
              ))}
              {m.check.map((t) => (
                <li key={t} className="flex items-center gap-2 text-body-1 text-slate-800">
                  <span className="flex size-5 items-center justify-center text-body-1 font-bold text-slate-500">?</span>
                  {t} <span className="text-body-2 text-slate-600">확인 필요</span>
                </li>
              ))}
            </ul>
          ) : !isNew ? (
            // 회원인데 결과에 없는 제도 = 사업주가 신청하는 제도(support-003). 웹사이트 결과에서도 뺀다
            <p className="mt-2 text-body-2 break-keep text-slate-700">사업주가 신청하는 제도라 내 조건과 견주지 않았어요. 이 제도로 채용되면 일하는 분은 따로 신청하지 않아도 돼요.</p>
          ) : (
            <>
              <p className="mt-2 text-body-2 break-keep text-slate-700">지원금 찾기를 하면 이 제도와 내 조건을 비교해 볼 수 있어요.</p>
              <button type="button" onClick={() => askLogin("support")} className="mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800">
                지원금 찾기
              </button>
            </>
          )}
        </section>

        <section className="bg-white px-5 py-6">
          <h2 className="text-title-3 font-semibold text-slate-900">지원 요강</h2>
          <dl className="mt-3 divide-y divide-slate-100">
            {rows.map(([k, v]) => (
              <div key={k} className="flex gap-4 py-3">
                <dt className="w-18 shrink-0 text-body-2 text-slate-600">{k}</dt>
                <dd className="min-w-0 flex-1 text-body-2 font-medium break-keep text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {p.requiredDocuments?.length ? (
          <section className="bg-white px-5 py-6">
            <h2 className="text-title-3 font-semibold text-slate-900">필요서류</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {p.requiredDocuments.map((d) => (
                <li key={d} className="rounded-lg bg-baro-field px-3 py-1.5 text-body-2 font-medium text-slate-800">
                  {d}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="bg-white px-5 py-6">
          <h2 className="text-title-3 font-semibold text-slate-900">사업 상세</h2>
          <p className="mt-3 text-body-2 break-keep text-slate-800">{p.description}</p>
          <p className="mt-5 text-body-3 break-keep text-slate-500">이 정보는 {p.organization}에서 제공한 내용이에요. 신청하면 공식 페이지로 이동해요.</p>
        </section>
      </div>

      <div aria-hidden className="h-[calc(5.5rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-5 py-3">
          <SaveSupport large className="size-14 shrink-0 rounded-xl border border-slate-300 [&>span]:border-0" />
          <a href={p.applyUrl ?? p.sourceUrl ?? "#"} target="_blank" rel="noopener noreferrer" className="flex h-14 flex-1 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            공식 신청페이지 보기
            <ExternalLink className="size-5" aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );
}
