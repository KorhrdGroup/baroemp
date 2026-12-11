"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Check, ChevronDown, ClipboardList, Compass, FileText, HandHeart, ThumbsUp, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { AiReportBox } from "@/features/ai-report/ai-report-box";
import type { AIResumeReviewResult, ResumeDetail } from "@/types";
import { agentShort, applyAutoFix, kstDotDate, fixCurrentText, reviewFixes, reviewScore, toSaveInput, type ReviewFix } from "@/lib/app-shell/resume-view";
import { getMyResumeDetailAction, saveResumeAction } from "@/features/resume/resume-actions";
import { AppSheet } from "./app-sheet";
import { AppAssessmentWaiting } from "./app-assessment-waiting";

/*
  앱 AI 이력서 점검(확정안 resume.tsx ResumePickSheet · AgentSheet · ReviewSheet, 12/9 c5e476d · 32fa005).
  - 점검 창: 맨 위 점검할 이력서 한 줄(둘 이상이면 누르면 고르는 시트가 하나 더, 대표가 먼저 골라져 있다) → 기준 두 칸 단추(웹 resume-agents 넷 = 이력서 양식) → 점검 시작
  - 결과(화면 전체 판): 점수(진한 파랑 = 지금, 연한 파랑 = 다 고치면) · 안내 한 줄 · 잘하신 부분(위) · 고칠 곳(필수 빨강 딱지, 점수 영향 순)
    펼치면 지금 문장 · AI 가 고친 문장 → 적용하기(그 칸에 넣어 저장) · 직접 고쳤어요, AI 문장이 없으면 고치러 가기(고치기 화면 그 구역)
  점검 · 기준 바꾸기 · 적용 저장은 웹 편집기와 같은 액션(changeResumeTemplateAction · reviewResumeAiAction · saveResumeAction, 본인 것만).
  웹 편집기에서는 점검 전에 저장하지만, 목록에서는 고칠 것이 없어 바로 점검한다. 시장 비교 카드(웹 편집기 점검 뒤)는 확정안에 없어 뺐다.
*/

export interface AppResumeItem {
  id: string;
  title: string;
  desiredJobTitle?: string;
  updatedAt: string;
  completeness: number;
  isPrimary: boolean;
  templateId?: string;
}

export interface AppAgent {
  id: string;
  code?: string;
  name: string;
  description?: string;
}

/** 기준 그림(이모지 대신 앱 선 그림). 모르는 양식은 문서 그림 */
const AGENT_ICONS: Record<string, LucideIcon> = { STANDARD: ClipboardList, EXPERIENCED: Briefcase, MIDLIFE: Compass, CARE_WELFARE: HandHeart };

const sheetPad = "px-5 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))]";

/** 점검할 이력서 고르기(점검 창 위에 하나 더). 고르면 바로 닫힌다 */
export function ResumePickSheet({ resumes, value, onClose, onPick }: { resumes: AppResumeItem[]; value?: string; onClose: () => void; onPick: (id: string) => void }) {
  return (
    <AppSheet label="점검할 이력서 고르기" onClose={onClose} className={cn("max-h-[80dvh] overflow-y-auto", sheetPad)}>
      {(close) => (
        <>
          <h2 className="text-title-3 font-bold text-slate-900">점검할 이력서</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {resumes.map((r) => {
              const on = r.id === value;
              const pct = Math.round(r.completeness);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      onPick(r.id);
                      close();
                    }}
                    className="flex min-h-17 w-full items-center gap-3 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {r.isPrimary && <span className="shrink-0 rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold text-white">대표</span>}
                        <span className={cn("truncate text-body-1 text-slate-900", on ? "font-semibold" : "font-medium")}>{r.title || "제목 없는 이력서"}</span>
                      </span>
                      <span className="mt-0.5 block text-body-3 text-slate-600">{pct < 100 ? `${pct}% 채움` : "완성"} · {kstDotDate(r.updatedAt)} 고침
                      </span>
                    </span>
                    <Check className={cn("size-6 shrink-0 text-baro-blue", !on && "invisible")} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </AppSheet>
  );
}

/** 점검 창. 점검 시작을 누르면 결과가 올 때까지 창을 붙잡아 두고(닫히지 않음) 돌아가는 글씨를 보인다 */
export function AgentSheet({
  resume: cur,
  agents,
  canChange,
  onChange,
  onClose,
  onStart,
}: {
  resume?: AppResumeItem;
  agents: AppAgent[];
  canChange: boolean;
  onChange: () => void;
  onClose: () => void;
  /** 점검(기준이 바뀌었으면 먼저 바꾼다). 끝나면 결과 판을 연다. false = AI 동의 창에서 취소(이 창은 그대로) */
  onStart: (resumeId: string, agentId: string | undefined) => Promise<boolean | void>;
}) {
  // 처음엔 이 이력서의 지금 기준(양식). 이력서를 바꾸면 그 이력서의 기준으로
  const [picked, setPicked] = useState<{ resumeId?: string; agentId?: string }>({});
  const agentId = picked.resumeId === cur?.id && picked.agentId ? picked.agentId : (cur?.templateId ?? agents[0]?.id);
  const agent = agents.find((a) => a.id === agentId);
  const [error, setError] = useState<string | null>(null);
  const [pending, startCheck] = useTransition();
  return (
    <AppSheet label="AI 이력서 점검" locked={pending} onClose={onClose} className={cn("max-h-[92dvh] overflow-y-auto", sheetPad)}>
      {(close) => (
        <>
          <h2 className="text-title-3 font-bold text-slate-900">AI 이력서 점검</h2>

          {/* 이력서는 한 줄. 둘 이상이면 누르면 고르는 시트가 하나 더 올라온다 */}
          <p className="mt-5 text-body-2 font-semibold text-slate-700">점검할 이력서</p>
          <button type="button" disabled={!canChange || pending} onClick={onChange} className="mt-2 flex h-14 w-full items-center gap-2 rounded-xl border border-slate-300 px-4 text-left">
            {cur?.isPrimary && <span className="shrink-0 rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold text-white">대표</span>}
            <span className="min-w-0 flex-1 truncate text-body-1 font-semibold text-slate-900">{cur ? cur.title || "제목 없는 이력서" : ""}</span>
            {canChange && <ChevronDown className="size-5 shrink-0 text-slate-500" aria-hidden />}
          </button>

          {/* 기준은 이름만 두 칸, 고른 기준의 설명은 아래 한 줄 */}
          <p className="mt-6 text-body-2 font-semibold text-slate-700">점검 기준</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {agents.map((a) => {
              const on = a.id === agentId;
              const Icon = (a.code && AGENT_ICONS[a.code]) || FileText;
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  disabled={pending}
                  onClick={() => setPicked({ resumeId: cur?.id, agentId: a.id })}
                  // 큰 글씨: "중장년 재취업"이 두 줄로 접혀도 칸 안에 들게 높이를 풀어 둔다(최소 56px)
                  className={cn(
                    "flex h-14 items-center gap-2 rounded-xl border px-3.5 text-left [html[data-ah-big]_&]:h-auto [html[data-ah-big]_&]:min-h-14 [html[data-ah-big]_&]:py-2",
                    on ? "border-baro-blue bg-blue-50" : "border-slate-300",
                  )}
                >
                  <Icon className={cn("size-5 shrink-0", on ? "text-baro-blue" : "text-slate-600")} aria-hidden />
                  <span className={cn("text-body-1 leading-tight break-keep", on ? "font-semibold text-baro-blue" : "font-medium text-slate-800")}>{agentShort(a).name}</span>
                </button>
              );
            })}
          </div>
          {agent && <p className="mt-3 px-1 text-body-2 break-keep text-slate-600">{agentShort(agent).why}</p>}
          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-body-2 font-medium text-baro-danger">
              {error}
            </p>
          )}

          <div className="mt-6 grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={close} disabled={pending} className="h-14 rounded-xl border border-slate-300 px-6 text-body-1 font-medium text-slate-800">
              취소
            </button>
            <button
              type="button"
              disabled={!cur || pending}
              aria-busy={pending}
              onClick={() => {
                if (!cur) return;
                setError(null);
                startCheck(async () => {
                  try {
                    if ((await onStart(cur.id, agentId)) !== false) close();
                  } catch {
                    setError("점검하지 못했어요. 잠시 뒤 다시 해 주세요.");
                  }
                });
              }}
              className="h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
            >
              {pending ? "점검하는 중…" : "점검 시작"}
            </button>
          </div>
        </>
      )}
    </AppSheet>
  );
}

/** 점검이 이보다 오래 걸리면 "조금 더 걸리고 있어요" 한 줄 */
const REVIEW_SLOW_MS = 25_000;

/**
 * AI 이력서 점검을 기다리는 화면(12/11 피드백: 단추만 "점검하는 중…"이면 멈춘 줄 안다).
 * 직업진단 · 지원금 찾기와 같은 오리 화면 — 둘레 그림은 이력서 것, 말풍선에 고른 점검 기준 이름이 들어간다.
 * 점검 시트(판, z-60) 위에 덮어야 해서 body 에 그린다(z-70). AI 동의 창이 끝나고 점검이 실제로 돌 때만 띄운다(app-resume-screen startReview).
 * 점검은 시작하면 서버에서 끝까지 돌아 취소 단추는 두지 않는다.
 */
export function ReviewWaiting({ agentName, done }: { agentName: string; done: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), REVIEW_SLOW_MS);
    return () => clearTimeout(t);
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="relative z-[70]" role="dialog" aria-modal="true" aria-label="AI 이력서 점검 중">
      <AppAssessmentWaiting
        title="이력서를 점검하고 있어요"
        steps={["이력서를 읽고 있어요", `${agentName} 기준으로 살펴보고 있어요`, "고칠 곳을 찾고 있어요", "고친 문장을 쓰고 있어요"]}
        say={["이력서를 꼼꼼히 읽는 중이에요", `${agentName} 기준으로 볼게요`, "고치면 좋을 곳을 찾고 있어요", "고친 문장을 쓰는 중이에요"]}
        doneSay="다 봤어요!"
        orbitArt={["resume", "check", "star", "send"]}
        expectSeconds={20}
        done={done}
      >
        {slow && !done && (
          <p role="status" className="mt-8 w-full max-w-xs text-center text-body-2 break-keep text-slate-600">
            조금 더 걸리고 있어요. 이 화면 그대로 기다려 주세요.
          </p>
        )}
      </AppAssessmentWaiting>
    </div>,
    document.body,
  );
}

export interface ReviewOpen {
  resumeId: string;
  title: string;
  agentName: string;
  review: AIResumeReviewResult;
  /** 점검한 때의 이력서(펼친 칸의 "지금" 문장) */
  detail: ResumeDetail | null;
}

export function ReviewSheet({ open, onClose }: { open: ReviewOpen; onClose: () => void }) {
  const router = useRouter();
  const [fixes] = useState<ReviewFix[]>(() => reviewFixes(open.review));
  const [fixed, setFixed] = useState<string[]>([]);
  const [now, setNow] = useState(open.detail);
  const [active, setActive] = useState<string | null>(fixes[0]?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState<string | null>(null);
  const [, startApply] = useTransition();
  const { score, projected, left, mustLeft } = reviewScore(open.review.score, fixes, fixed);

  // "직접 고쳤어요"로 끝낸 것은 되돌릴 수 있다(12/10 피드백: 실수로 눌러도 다시 열 수 없었다). AI 문장을 적용한 것은 이미 저장돼 되돌리지 않는다
  const [manual, setManual] = useState<string[]>([]);
  const done = (id: string, byHand = false) => {
    const next = [...fixed, id];
    setFixed(next);
    // 직접 고쳤다고 한 칸은 펼친 채로 둔다 — 그 자리에서 "아직 안 고쳤어요"로 되돌릴 수 있다는 것이 보이게. AI 문장을 적용한 칸만 다음 칸으로 넘어간다
    if (byHand) setManual((m) => [...m, id]);
    else setActive(fixes.find((f) => !next.includes(f.id))?.id ?? null);
  };
  const undo = (id: string) => {
    setFixed((x) => x.filter((v) => v !== id));
    setManual((m) => m.filter((v) => v !== id));
    setActive(id);
  };
  // 적용하기: 지금 이력서를 다시 읽어 그 칸에 AI 문장을 넣고 저장한다(목록에서는 열린 편집 화면이 없다)
  const apply = (f: ReviewFix) => {
    if (!f.autoFix || applying) return;
    setError(null);
    setApplying(f.id);
    startApply(async () => {
      try {
        const latest = await getMyResumeDetailAction(open.resumeId);
        const next = latest && applyAutoFix(latest, f.autoFix!);
        if (!next) throw new Error("칸을 찾지 못했어요");
        const saved = await saveResumeAction(toSaveInput(next));
        setNow(saved);
        done(f.id);
        router.refresh(); // 목록 카드의 완성도
      } catch {
        setError("적용하지 못했어요. 고치기 화면에서 직접 고쳐 주세요.");
      } finally {
        setApplying(null);
      }
    });
  };

  return (
    <AppSheet page label="AI 점검 결과" locked={applying !== null} onClose={onClose}>
      {(close) => (
        <>
          <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
            <h2 className="text-body-1 font-semibold text-slate-900">AI 점검 결과</h2>
            <button type="button" aria-label="닫기" onClick={close} className="flex size-12 items-center justify-center text-slate-800">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          {/* 12/10 피드백: 이 화면만 꾸밈이 없었다 → 다른 앱 화면처럼 옅은 회색 바탕에 흰 카드(점수 · 잘하신 부분 · 고칠 곳), 파란 주 단추 */}
          <div className="w-full flex-1 overflow-y-auto bg-baro-field">
            <div className="mx-auto w-full max-w-xl space-y-3 px-4 pt-3 pb-6">
              {/* 점수: 지금 점수는 진한 파랑, 다 고치면 오를 만큼은 연한 파랑으로 막대에 같이. 안내는 한 줄 */}
              <section className="rounded-card bg-white p-5">
                <div className="flex items-center gap-3">
                  {/* 12/11: 파란 칸 속 반짝이(AI 티)는 뺐다 */}
                  <p className="min-w-0 flex-1">
                    <span className="block text-body-3 font-semibold text-baro-blue">{open.agentName} 기준</span>
                    <span className="block truncate text-body-1 font-semibold text-slate-900">{open.title || "제목 없는 이력서"}</span>
                  </p>
                  <p className="shrink-0 text-right">
                    <span className="block text-[40px] leading-none font-extrabold tracking-[-0.03em] text-baro-blue tabular-nums">{score}</span>
                    <span className="mt-1 block text-caption-1 font-medium text-slate-600">/ 100점</span>
                  </p>
                </div>
                <div className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-blue-200" style={{ width: `${projected}%` }} />
                  <span className="absolute inset-y-0 left-0 rounded-full bg-baro-blue transition-[width] duration-500" style={{ width: `${score}%` }} />
                </div>
                <p className="mt-3 text-body-2 break-keep text-slate-700">
                  {left ? (
                    <>
                      다 고치면 <b className="font-semibold text-baro-blue">{projected}점</b>까지 올라요
                    </>
                  ) : fixes.length ? (
                    "고칠 곳을 모두 고쳤어요"
                  ) : (
                    "크게 고칠 곳이 없어요"
                  )}
                </p>
              </section>

              {/* 잘한 점을 먼저. 고칠 곳보다 위 */}
              {open.review.strengths.length > 0 && (
                <section className="rounded-card bg-white p-5">
                  <h3 className="flex items-center gap-1.5 text-title-3 font-semibold text-slate-900">
                    <ThumbsUp className="size-5 shrink-0 text-emerald-600" aria-hidden />
                    잘하신 부분
                  </h3>
                  <ul className="mt-3 space-y-2 rounded-xl bg-emerald-50/70 px-4 py-3">
                    {open.review.strengths.map((g) => (
                      <li key={g} className="flex items-start gap-2 text-body-2 break-keep text-slate-800">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" strokeWidth={2.8} aria-hidden />
                        {g}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {fixes.length > 0 && (
                <section>
                  {/* 큰 글씨: 오른쪽 안내가 좁아 접히므로 제목 아래 한 줄로 */}
                  <h3 className="mt-2 flex items-baseline justify-between gap-2 px-1 text-title-3 font-semibold text-slate-900 [html[data-ah-big]_&]:flex-wrap [html[data-ah-big]_&]:gap-y-0.5">
                    고칠 곳 {left}개
                    <span className="text-body-3 font-medium text-slate-600 [html[data-ah-big]_&]:basis-full">{mustLeft ? "필수부터 고치면 가장 크게 올라요" : "점수 영향 순"}</span>
                  </h3>
                  {error && (
                    <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-body-2 font-medium text-baro-danger">
                      {error}
                    </p>
                  )}
                  <ul className="mt-3 space-y-2.5">
                    {fixes.map((f, i) => {
                      const isDone = fixed.includes(f.id);
                      const canUndo = isDone && manual.includes(f.id);
                      const isOpen = active === f.id && (!isDone || canUndo);
                      const current = now ? fixCurrentText(now, f) : "";
                      return (
                        <li key={f.id} className={cn("rounded-card bg-white", isOpen && "ring-2 ring-baro-blue")}>
                          {/* 끝낸 줄: 직접 고쳤다고 한 것은 다시 눌러 열고 되돌릴 수 있다. AI 문장을 적용한 것은 눌리지 않는다 */}
                          <button type="button" aria-expanded={isOpen} disabled={isDone && !canUndo} onClick={() => setActive(isOpen ? null : f.id)} className="flex min-h-16 w-full items-center gap-3 px-4 text-left">
                            <span
                              className={cn(
                                "flex size-8 shrink-0 items-center justify-center rounded-full text-body-3 font-bold",
                                isDone ? "bg-emerald-50 text-emerald-600" : f.must ? "bg-rose-50 text-rose-600" : "bg-blue-50 text-baro-blue",
                              )}
                            >
                              {isDone ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}
                            </span>
                            <span className={cn("flex-1 text-body-1 break-keep", isDone ? "font-medium text-slate-500" : "font-semibold text-slate-900")}>{f.title}</span>
                            {f.must && !isDone && <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-body-3 font-semibold text-rose-600">필수</span>}
                            <span className={cn("shrink-0 text-right text-body-2 font-semibold", isDone ? "text-emerald-600" : "text-baro-blue")}>{isDone ? "완료" : `+${f.gain}`}</span>
                            {(!isDone || canUndo) && <ChevronDown className={cn("size-5 shrink-0 text-slate-500 transition-transform", isOpen && "rotate-180")} aria-hidden />}
                          </button>
                          {isOpen && (
                            <div className="px-4 pb-4">
                              <p className="text-body-2 break-keep text-slate-700">{f.hint}</p>
                              {current && (
                                <p className="mt-2 rounded-xl bg-baro-field px-3.5 py-3 text-body-2 break-keep text-slate-600">
                                  <span className="block text-body-3 font-medium text-slate-500">지금</span>
                                  {current}
                                </p>
                              )}
                              {f.ai && (
                                <p className="mt-2 rounded-xl bg-blue-50/70 px-3.5 py-3 text-body-2 break-keep text-slate-900">
                                  <span className="block text-body-3 font-semibold text-baro-blue">
                                    AI가 이렇게 고쳐 드릴게요
                                  </span>
                                  {f.ai}
                                </p>
                              )}
                              <div className="mt-3 grid grid-cols-2 gap-2">
                                {canUndo ? (
                                  <button type="button" disabled={applying !== null} onClick={() => undo(f.id)} className="h-12 rounded-xl bg-slate-100 text-body-2 font-semibold text-slate-900">
                                    아직 안 고쳤어요
                                  </button>
                                ) : (
                                  <button type="button" disabled={applying !== null} onClick={() => done(f.id, true)} className="h-12 rounded-xl bg-slate-100 text-body-2 font-semibold text-slate-900">
                                    직접 고쳤어요
                                  </button>
                                )}
                                {f.ai ? (
                                  <button
                                    type="button"
                                    disabled={applying !== null}
                                    aria-busy={applying === f.id}
                                    onClick={() => apply(f)}
                                    className="h-12 rounded-xl bg-baro-blue text-body-2 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
                                  >
                                    {applying === f.id ? "적용하는 중…" : "적용하기"}
                                  </button>
                                ) : (
                                  <Link href={`/resume/${open.resumeId}/edit?go=${f.section}`} className="flex h-12 items-center justify-center rounded-xl bg-baro-blue text-body-2 font-semibold text-white">
                                    고치러 가기
                                  </Link>
                                )}
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
              {/* AI 결과 신고(스토어 정책): 점검 결과 맨 아래 */}
              <AiReportBox
                feature="resume_review"
                excerpt={[...open.review.strengths.map((g) => `잘함: ${g}`), ...fixes.map((f) => `고칠 곳: ${f.title} — ${f.hint}${f.ai ? ` / AI 문장: ${f.ai}` : ""}`)].join("\n")}
              />
            </div>
          </div>
          <div className="w-full shrink-0 bg-white shadow-[0_-1px_0_rgba(15,23,42,0.06)]">
            <div className="mx-auto w-full max-w-xl px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button type="button" onClick={close} disabled={applying !== null} className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
                다 봤어요
              </button>
            </div>
          </div>
        </>
      )}
    </AppSheet>
  );
}
