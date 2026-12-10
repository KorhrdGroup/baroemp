"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Check, ChevronRight, HandHeart, Lightbulb, PenLine, Plus, Sparkles, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BackButton } from "./detail";
import { SheetFrame } from "./motion";

/*
  확정안 자기소개서(12/7). 웹사이트 자기소개서(/cover-letter/new · 편집 · 경험뱅크)를 앱 모양으로 옮겼다.
  - 이력서 탭 아래 "내 자기소개서" · "내 경험뱅크"
  - 새로 만들기: 양식 고르기 → 문항 고르기(최대 6개) → 넣을 경험 고르기 → 편집
  - 편집: 문항을 하나씩. AI 초안 만들기(고른 경험으로 문장) · AI로 다듬기(잘함 · 보완) · 글자 수
  - 경험 더하기: 한 화면에 질문 하나씩 다섯 칸(이름 · 상황 · 역할 · 한 일 · 결과)
  문항 · 양식 · 경험 예시 문장은 웹사이트와 같다. 시안이라 저장은 이 탭(sessionStorage) 안에서만.
*/
type Question = { id: string; short: string; text: string; limit: number };
const QUESTIONS: Question[] = [
  { id: "motive", short: "지원 동기", text: "지원 동기를 작성해주세요.", limit: 1000 },
  { id: "interest", short: "관심을 갖게 된 계기", text: "지원 분야에 관심을 갖게 된 계기를 작성해주세요.", limit: 1000 },
  { id: "career", short: "주요 경력", text: "지금까지의 경력과 주요 경험을 작성해주세요.", limit: 1500 },
  { id: "fit", short: "직무 적합성", text: "기존 경험을 지원 직무에서 어떻게 활용할 수 있는지 작성해주세요.", limit: 1500 },
  { id: "strength", short: "나의 강점", text: "나의 강점을 작성해주세요.", limit: 1000 },
  { id: "problem", short: "문제해결 경험", text: "문제해결 또는 협업 경험을 작성해주세요.", limit: 1500 },
  { id: "people", short: "대인관계 경험", text: "대인관계 또는 상담 경험을 작성해주세요.", limit: 1500 },
  { id: "conflict", short: "갈등 대응 경험", text: "갈등이나 민원에 대응했던 경험을 작성해주세요.", limit: 1500 },
  { id: "attitude", short: "책임감과 업무 태도", text: "책임감과 업무 태도에 대해 작성해주세요.", limit: 1000 },
  { id: "contribute", short: "기여할 수 있는 점", text: "기관에서 기여할 수 있는 점을 작성해주세요.", limit: 1000 },
  { id: "goal", short: "입사 후 포부", text: "입사 후 포부를 작성해주세요.", limit: 1000 },
];
const Q = (id: string) => QUESTIONS.find((q) => q.id === id)!;
const TEMPLATES = [
  { id: "general", icon: User, name: "일반 자기소개서", why: "아직 어디에 낼지 안 정했다면. 지원 동기부터 입사 후 포부까지 두루 쓰는 문항이에요.", qs: ["motive", "career", "strength", "problem", "goal"] },
  { id: "midlife", icon: Briefcase, name: "중장년 재취업 자기소개서", why: "지금까지 해오신 일이 새 일자리에서 어떻게 쓰일지 보여주는 문항이에요.", qs: ["interest", "career", "fit", "strength", "goal"] },
  { id: "care", icon: HandHeart, name: "복지 · 돌봄 자기소개서", why: "요양 · 복지처럼 사람을 마주하는 일에 내요. 대하는 태도와 책임감을 묻는 문항이에요.", qs: ["motive", "interest", "people", "conflict", "attitude", "contribute"] },
];
const MAX_Q = 6;

type Exp = { id: string; title: string; situation: string; task: string; action: string; result: string; edited: string };
const EXP_FIELDS = [
  // picks: 누르면 칸에 들어가는 예시(12/9). 무엇을 써야 할지 막막할 때 고쳐 쓰는 출발점
  { key: "title", q: "이 경험을 뭐라고 부르면 좋을까요?", ex: "예: 치매 어르신과 신뢰 쌓기", picks: ["어르신과 신뢰 쌓기", "고객 불만 줄이기", "새 동료 가르치기", "바쁜 날 일 나눠 맡기"] },
  { key: "situation", q: "어떤 상황이었나요?", ex: "예: 요양원에서 낯을 많이 가리시는 어르신을 맡게 됐어요", picks: ["낯을 많이 가리시는 어르신을 맡게 됐어요", "같은 불만이 자꾸 되풀이됐어요", "갑자기 일손이 모자랐어요"] },
  { key: "task", q: "어떤 역할을 맡았나요?", ex: "예: 어르신이 식사와 활동에 잘 참여하시도록 돕는 일", picks: ["어르신의 식사와 활동을 돕는 일을 맡았어요", "민원 응대를 맡았어요", "새로 온 동료를 가르치는 일을 맡았어요"] },
  { key: "action", q: "무엇을 했나요?", ex: "예: 매일 같은 시간에 말을 걸고, 좋아하시는 노래를 함께 불렀어요", picks: ["매일 같은 시간에 먼저 말을 걸었어요", "자주 생기는 일을 정리해 순서를 만들었어요", "동료와 일을 나눠 맡았어요"] },
  { key: "result", q: "결과는 어땠나요?", ex: "예: 한 달 뒤 먼저 웃으며 인사해 주셨어요", picks: ["먼저 웃으며 인사해 주셨어요", "같은 민원이 눈에 띄게 줄었어요", "마감 날짜를 지켰어요"] },
] as const;
const SAMPLE_EXP: Exp[] = [
  { id: "e1", title: "치매 어르신과 신뢰 쌓기", situation: "요양원에서 낯을 많이 가리시는 어르신을 맡게 됐어요.", task: "어르신이 식사와 활동에 잘 참여하시도록 돕는 일을 맡았어요.", action: "매일 같은 시간에 말을 걸고, 좋아하시는 노래를 함께 불렀어요.", result: "한 달 뒤 먼저 웃으며 인사해 주셨어요.", edited: "12.03" },
  { id: "e2", title: "되풀이되던 고객 불만 줄이기", situation: "고객센터에서 같은 불만이 자꾸 되풀이됐어요.", task: "민원 응대를 맡았어요.", action: "자주 오는 불만을 정리해 응대 순서를 만들고 동료와 나눴어요.", result: "같은 민원이 눈에 띄게 줄었어요.", edited: "11.28" },
];

type Letter = { title: string; template: string; qs: string[]; answers: Record<string, string>; exps: string[]; edited?: string };
const SAMPLE_LETTER: Letter = {
  title: "요양보호사 지원용 자기소개서",
  template: "midlife",
  qs: TEMPLATES[1].qs,
  answers: {
    interest: "어머니를 오래 모시면서 돌봄이 한 사람의 하루를 얼마나 바꾸는지 알게 됐어요. 그래서 요양보호사 자격을 따고 이 일을 시작하려고 합니다.",
    career: "사무 · 고객응대 일을 20년 했어요. 고객센터에서는 되풀이되던 불만을 정리해 응대 순서를 만들었고, 같은 민원이 눈에 띄게 줄었어요.",
  },
  exps: ["e1", "e2"],
};

/* 시안 저장: 이 탭 안에서만(sessionStorage). 처음엔 예시. toast.tsx 처럼 바뀌면 알림을 보내 같은 화면의 다른 구역도 따라 바뀐다. */
const LETTER_KEY = "zz-cover-letter";
const EXP_KEY = "zz-experiences";
const CHANGE = "zz-cover-change";
const subscribe = (fn: () => void) => {
  window.addEventListener(CHANGE, fn);
  return () => window.removeEventListener(CHANGE, fn);
};
const save = (key: string, v: unknown) => {
  sessionStorage.setItem(key, JSON.stringify(v));
  window.dispatchEvent(new Event(CHANGE));
};
/** 처음 그릴 때(서버)는 예시로, 붙은 뒤엔 저장값으로. fallback 은 모듈 상수만 넘긴다. */
function useStored<T>(key: string, fallback: T) {
  const raw = useSyncExternalStore(subscribe, () => sessionStorage.getItem(key), () => null);
  const v = useMemo(() => (raw ? (JSON.parse(raw) as T) : fallback), [raw, fallback]);
  return [v, (next: T) => save(key, next)] as const;
}

const today = () => new Date().toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit" }).replace(/\.\s?/g, ".").replace(/\.$/, "");

/* ───────── 이력서 탭 아래 두 구역 ───────── */

/** 새로 만들기 줄(고워크 카드처럼 위 작은 파란 글씨 · 아래 굵은 글씨, 12/7). 자기소개서도 같이 쓴다 */
export function NewRow({ href, top, title }: { href: string; top: string; title: string }) {
  return (
    <Link href={href} className="flex items-center gap-3.5 rounded-card bg-white px-6 py-5">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
        <Plus className="size-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-balance text-baro-blue-600">{top}</span>
        <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </Link>
  );
}


export function CoverLetterSection() {
  const [letter] = useStored(LETTER_KEY, SAMPLE_LETTER);
  const filled = letter.qs.filter((q) => letter.answers[q]?.trim()).length;
  return (
    <section>
      <h3 className="px-1 pb-4 text-title-3 font-bold tracking-[-0.01em] text-slate-900">
        내 자기소개서 <span className="font-medium text-slate-600">1</span>
      </h3>
      <ul className="space-y-4">
        <li className="rounded-card bg-white p-6">
          {/* 이력서 카드와 같은 모양(12/9). 자기소개서는 보라 그림 */}
          <div className="flex items-start gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
              <PenLine className="size-6" strokeWidth={2.2} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("inline-flex rounded-full px-2 py-0.5 text-body-3 font-semibold", filled < letter.qs.length ? "bg-slate-100 text-slate-700" : "bg-blue-50 text-baro-blue")}>
                {filled < letter.qs.length ? `${letter.qs.length - filled}문항만 더 채우면 완성` : "완성했어요"}
              </span>
              <span className="mt-1.5 block text-body-1 font-semibold text-slate-900">{letter.title || "제목 없는 자기소개서"}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">{letter.edited ?? "12.06"} 고침</span>
            </span>
          </div>
          <Link href="/zz-home/final/cover-letter/edit" className={cn("mt-5 flex h-12 items-center justify-center rounded-xl text-body-1 font-semibold", filled < letter.qs.length ? "bg-baro-blue text-white" : "border border-slate-300 text-slate-900")}>
            이어서 쓰기
          </Link>
        </li>
        <li>
          <NewRow href="/zz-home/final/cover-letter/new" top="경험뱅크에서 골라 채워요" title="새 자기소개서 만들기" />
        </li>
      </ul>
    </section>
  );
}

export function ExperienceBank() {
  const [exps, setExps] = useStored(EXP_KEY, SAMPLE_EXP);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Exp | null>(null);
  const [editing, setEditing] = useState<Exp | null>(null);
  const filled = (e: Exp) => [e.situation, e.task, e.action, e.result].filter(Boolean).length;
  return (
    <section>
      <div className="flex items-center justify-between px-1 pb-1.5">
        <h3 className="text-title-3 font-bold tracking-[-0.01em] text-slate-900">
          내 경험뱅크 <span className="font-medium text-slate-600">{exps.length}</span>
        </h3>
        <button type="button" onClick={() => setAdding(true)} className="-mr-1 flex h-10 items-center gap-0.5 px-1 text-body-2 font-medium text-slate-700">
          <Plus className="size-4" aria-hidden />
          경험 더하기
        </button>
      </div>
      <p className="px-1 pb-4 text-body-2 break-keep text-slate-600">여기 적어 둔 경험은 자기소개서 문항을 쓸 때 그대로 불러와 쓸 수 있어요.</p>
      <ul className="divide-y divide-slate-100 rounded-card bg-white">
        {exps.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => setOpen(e)} className="flex min-h-18 w-full items-center gap-3.5 px-6 py-4.5 text-left">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <Lightbulb className="size-5" strokeWidth={2.2} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-1 font-semibold break-keep text-slate-900">{e.title}</span>
                <span className="block text-body-3 text-slate-600">
                  {/* 다 채운 경험은 날짜만, 덜 채웠으면 남은 칸만(12/9) */}
                  {filled(e) < 4 && <span className="font-semibold text-slate-800">{4 - filled(e)}칸 남음 · </span>}
                  {e.edited} 고침
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {adding && <ExperienceSheet onClose={() => setAdding(false)} onSave={(e) => setExps([e, ...exps])} />}
      {editing && <ExperienceSheet initial={editing} onClose={() => setEditing(null)} onSave={(e) => setExps(exps.map((x) => (x.id === e.id ? e : x)))} />}
      {open && <ExperienceView exp={open} onClose={() => setOpen(null)} onEdit={() => setEditing(open)} onDelete={() => setExps(exps.filter((x) => x.id !== open.id))} />}
    </section>
  );
}

/** 경험 더하기: 한 화면에 질문 하나(웹사이트 experience-form-dialog 다섯 칸). 제목만 있어도 저장. */
function ExperienceSheet({ initial, onClose, onSave }: { initial?: Exp; onClose: () => void; onSave: (e: Exp) => void }) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>(initial ? { ...initial } : {});
  const f = EXP_FIELDS[step];
  const last = step === EXP_FIELDS.length - 1;
  return (
    <SheetFrame page label={initial ? "내 경험 고치기" : "내 경험 더하기"} onClose={onClose}>
      {(close) => {
        const finish = () => {
          onSave({ id: initial?.id ?? `e${Date.now()}`, title: draft.title ?? "", situation: draft.situation ?? "", task: draft.task ?? "", action: draft.action ?? "", result: draft.result ?? "", edited: today() });
          close();
        };
        return (
          <>
            <div className="mx-auto w-full max-w-xl shrink-0 pt-[env(safe-area-inset-top)]">
              <div className="flex h-14 items-center justify-between pr-2 pl-5">
                <h2 className="text-body-1 font-semibold text-slate-900">{initial ? "내 경험 고치기" : "내 경험 더하기"}</h2>
                <button type="button" aria-label="닫기" onClick={close} className="flex size-12 items-center justify-center text-slate-800">
                  <X className="size-6" aria-hidden />
                </button>
              </div>
              <div className="flex items-center gap-3 px-5">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <span className="block h-full rounded-full bg-baro-blue transition-[width] duration-300" style={{ width: `${((step + 1) / EXP_FIELDS.length) * 100}%` }} />
                </span>
                <span className="text-body-3 font-medium text-slate-600">
                  {step + 1} / {EXP_FIELDS.length}
                </span>
              </div>
            </div>
            <div key={step} className="zz-swap mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-8 [html[data-zz-big]_&]:pt-6">
              <h3 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{f.q}</h3>
              <textarea
                autoFocus
                value={draft[f.key] ?? ""}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                rows={step ? 4 : 2}
                placeholder={f.ex}
                className="mt-5 w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400"
              />
              <p className="mt-2 text-body-2 text-slate-600">{step ? "떠오르지 않으면 비워 두고 넘어가도 괜찮아요." : "제목만 써도 저장돼요. 나머지는 나중에 채워도 괜찮아요."}</p>
              <p className="mt-6 text-body-2 font-semibold text-slate-700">이렇게 써 볼 수도 있어요</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {f.picks.map((p) => (
                  <li key={p}>
                    <button type="button" onClick={() => setDraft({ ...draft, [f.key]: p })} className="rounded-full border border-slate-300 px-3.5 py-2 text-left text-body-2 font-medium break-keep text-slate-800">
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {/* 둘째 칸부터는 남은 칸을 건너뛰고 바로 저장할 수 있다(12/9) */}
            {step > 0 && !last && (
              <div className="mx-auto w-full max-w-xl shrink-0 px-5">
                <button type="button" onClick={finish} className="h-11 w-full text-body-2 font-semibold text-slate-600 underline underline-offset-4">
                  여기까지 저장하고 나머지는 나중에
                </button>
              </div>
            )}
            <div className="mx-auto grid w-full max-w-xl shrink-0 grid-cols-[auto_1fr] gap-2 px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button type="button" disabled={!step} onClick={() => setStep(step - 1)} className="h-14 rounded-xl border border-slate-300 px-6 text-body-1 font-medium text-slate-800 disabled:invisible">
                이전
              </button>
              <button
                type="button"
                disabled={!draft.title?.trim()}
                onClick={() => (last ? finish() : setStep(step + 1))}
                className="h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
              >
                {last ? (initial ? "고친 내용 저장하기" : "경험 저장하기") : "다음"}
              </button>
            </div>
          </>
        );
      }}
    </SheetFrame>
  );
}

function ExperienceView({ exp, onClose, onEdit, onDelete }: { exp: Exp; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <SheetFrame label={exp.title} onClose={onClose} className="max-h-[85dvh] overflow-y-auto px-5 pt-7 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <p className="text-body-3 font-medium text-slate-600">내 경험</p>
          <h2 className="mt-1 text-title-3 font-semibold text-slate-900">{exp.title}</h2>
          <ol className="mt-5 space-y-4">
            {EXP_FIELDS.slice(1).map((f, i) => (
              <li key={f.key}>
                <p className="text-body-2 font-medium text-slate-600">
                  {i + 1}. {f.q}
                </p>
                <p className={cn("mt-1 text-body-1 break-keep", exp[f.key] ? "text-slate-900" : "text-slate-400")}>{exp[f.key] || "아직 안 썼어요"}</p>
              </li>
            ))}
          </ol>
          {/* 할 수 있는 일(12/9): 이 경험으로 자기소개서 쓰기 · 고치기 · 지우기(한 번 더 묻는다) */}
          <Link href="/zz-home/final/cover-letter/new" className="mt-7 flex h-14 items-center justify-center gap-1.5 rounded-xl [html[data-zz-big]_&]:mt-5 bg-baro-blue text-body-1 font-semibold text-white">
            <PenLine className="size-5" aria-hidden />
            이 경험으로 자기소개서 쓰기
          </Link>
          {asking ? (
            <div className="mt-2 rounded-xl bg-rose-50 px-4 py-3">
              <p className="text-body-2 font-semibold text-slate-900">이 경험을 지울까요? 지우면 되돌릴 수 없어요.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAsking(false)} className="h-12 rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800">
                  그만두기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete();
                    close();
                  }}
                  className="h-12 rounded-xl bg-rose-600 text-body-1 font-semibold text-white"
                >
                  지우기
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onEdit();
                  close();
                }}
                className="h-12 rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
              >
                고치기
              </button>
              <button type="button" onClick={() => setAsking(true)} className="h-12 rounded-xl border border-slate-300 text-body-1 font-medium text-rose-600">
                지우기
              </button>
            </div>
          )}
        </>
      )}
    </SheetFrame>
  );
}

/* ───────── 새 자기소개서 ───────── */

export function CoverLetterNew() {
  const router = useRouter();
  const [exps, setExps] = useStored(EXP_KEY, SAMPLE_EXP);
  const [step, setStep] = useState(0);
  const [tpl, setTpl] = useState(TEMPLATES[1]);
  const [qs, setQs] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const chosen = picked ?? exps.map((e) => e.id);
  const toggleQ = (id: string) => setQs(qs.includes(id) ? qs.filter((x) => x !== id) : qs.length < MAX_Q ? [...qs, id] : qs);
  const create = () => {
    save(LETTER_KEY, { title: title.trim() || `${tpl.name}`, template: tpl.id, qs, answers: {}, exps: chosen, edited: today() } satisfies Letter);
    router.push("/zz-home/final/cover-letter/edit");
  };
  const STEP_TITLES = ["어떤 자기소개서를 만들까요?", "담을 문항을 골라 주세요", "자기소개서에 넣을 내 경험 고르기"];
  const STEP_HELP = [
    "골라 주시면 그에 맞는 문항을 미리 담아 드려요. 문항은 다음 단계에서 바꿀 수 있어요.",
    `최대 ${MAX_Q}개까지 담을 수 있어요. 나중에 편집 화면에서도 바꿀 수 있어요.`,
    "여기서 고른 경험을 재료로 AI가 문항별 초안을 써 드려요. 지금 없어도 괜찮아요.",
  ];

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white zz-tight">
      <header className="sticky top-0 z-30 bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          {step ? (
            <button type="button" onClick={() => setStep(step - 1)} className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
              <ChevronRight className="size-6 rotate-180" aria-hidden />
              이전
            </button>
          ) : (
            <BackButton fallback="/zz-home/final/resume" label="이력서" />
          )}
          <span className="text-body-2 font-medium text-slate-600">{step + 1} / 3</span>
        </div>
        <ol aria-hidden className="flex gap-1 px-5">
          {[0, 1, 2].map((k) => (
            <li key={k} className={cn("h-1.5 flex-1 rounded-full transition-colors", k <= step ? "bg-slate-800" : "bg-slate-200")} />
          ))}
        </ol>
      </header>

      <div key={step} className="zz-swap flex-1 px-5 pt-7 pb-6 [html[data-zz-big]_&]:pt-5">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{STEP_TITLES[step]}</h1>
        <p className="mt-2 text-body-2 break-keep text-slate-700">{STEP_HELP[step]}</p>

        {step === 0 && (
          <ul className="mt-6 space-y-3">
            {TEMPLATES.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setTpl(t);
                    setQs(t.qs);
                    setStep(1);
                  }}
                  className={cn("flex w-full items-start gap-4 rounded-card border p-5 text-left", t.id === "care" ? "border-baro-blue" : "border-slate-200")}
                >
                  <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", t.id === "care" ? "bg-blue-50 text-baro-blue" : "bg-baro-field text-slate-700")}>
                    <t.icon className="size-6" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-body-1 font-semibold text-slate-900">{t.name}</span>
                      {/* 직업진단 결과(요양보호사)에 맞는 양식에 추천(12/9) */}
                      {t.id === "care" && <span className="rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold text-white">진단 결과 추천</span>}
                    </span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-700">{t.why}</span>
                    <span className="mt-2 block text-body-3 font-medium text-slate-600">문항 {t.qs.length}개</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {step === 1 && (
          <>
            {/* 12/9: 고른 문항은 연한 파랑 + 체크(검은 바탕 대신). 엄지 표시와 아래 중복 목록은 뺐다. 양식의 추천 문항은 미리 골라져 있다 */}
            <p className="mt-5 flex items-center justify-between text-body-2 font-medium text-slate-700">
              <span>{tpl.name} 추천 문항을 미리 골라 두었어요</span>
              <span className={cn("shrink-0 font-semibold", qs.length ? "text-baro-blue" : "text-slate-500")}>
                {qs.length} / {MAX_Q}
              </span>
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {QUESTIONS.map((q) => {
                const on = qs.includes(q.id);
                const full = !on && qs.length >= MAX_Q;
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={full}
                      onClick={() => toggleQ(q.id)}
                      className={cn("flex h-11 items-center gap-1 rounded-full border px-4 text-body-2 disabled:opacity-40", on ? "border-baro-blue bg-blue-50 font-semibold text-baro-blue" : "border-slate-300 font-medium text-slate-800")}
                    >
                      {on && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                      {q.short}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!qs.length && <p className="mt-4 text-body-2 text-slate-600">문항을 한 개 이상 골라야 다음으로 갈 수 있어요.</p>}
            <label className="mt-6 block text-body-2 font-medium text-slate-700">
              자기소개서 이름 (선택)
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 요양보호사 지원용 자기소개서" className="mt-1.5 h-13 w-full rounded-xl border border-slate-300 px-4 text-body-1 text-slate-900 placeholder:text-slate-400" />
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <div className="mt-6 flex items-center justify-between">
              <p className="text-body-2 font-medium text-slate-700">
                {exps.length}개 중 {chosen.length}개를 골랐어요
              </p>
              <button type="button" onClick={() => setAdding(true)} className="-mr-1 flex h-10 items-center gap-0.5 px-1 text-body-2 font-medium text-slate-700">
                <Plus className="size-4" aria-hidden />
                경험 더하기
              </button>
            </div>
            <ul className="mt-3 space-y-2">
              {exps.map((e) => {
                const on = chosen.includes(e.id);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPicked(on ? chosen.filter((x) => x !== e.id) : [...chosen, e.id])}
                      className={cn("flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left", on ? "border-slate-800" : "border-slate-300")}
                    >
                      <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border", on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
                        {on && <Check className="size-4" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-body-1 font-semibold text-slate-900">{e.title}</span>
                        <span className="block truncate text-body-2 text-slate-600 [html[data-zz-big]_&]:line-clamp-2 [html[data-zz-big]_&]:whitespace-normal">{e.result || e.action || e.situation || e.task}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {step > 0 && (
        <div className="sticky bottom-0 bg-white px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={!qs.length}
            onClick={() => (step === 1 ? setStep(2) : create())}
            className="flex h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            {step === 2 && <Sparkles className="size-5" aria-hidden />}
            {step === 1 ? "다음" : "자기소개서 만들기"}
          </button>
        </div>
      )}
      {adding && (
        <ExperienceSheet
          onClose={() => setAdding(false)}
          onSave={(e) => {
            setExps([e, ...exps]);
            setPicked([...chosen, e.id]);
          }}
        />
      )}
    </div>
  );
}

/* ───────── 편집 ───────── */

/** 고른 경험으로 쓴 AI 초안(시안: 웹사이트 mock AI 처럼 상황 · 한 일 · 결과를 잇고 마무리 한 줄). */
const draftFrom = (es: Exp[]) =>
  es.length
    ? `${es.map((e) => [e.situation, e.action, e.result].filter(Boolean).join(" ")).join(" 또 ")} 이런 경험을 살려 요양보호사로서도 어르신 한 분 한 분을 먼저 살피며 책임감 있게 일하겠습니다.`
    : "";
const reviewOf = (text: string) =>
  text.length < 100
    ? [{ good: false, t: "답변이 짧아요. 구체적인 상황과 한 일, 결과를 조금 더 적어 보세요." }]
    : [
        { good: true, t: "묻는 것에 맞게 충분한 분량으로 썼어요." },
        { good: false, t: "숫자를 하나 넣으면 더 또렷해져요. 예: 한 달, 어르신 12분" },
      ];

export function CoverLetterEdit() {
  const [letter, setLetter] = useStored(LETTER_KEY, SAMPLE_LETTER);
  const [exps] = useStored(EXP_KEY, SAMPLE_EXP);
  const [i, setI] = useState(0);
  const [saved, setSaved] = useState(true);
  const [ai, setAi] = useState<{ kind: "draft"; text: string } | { kind: "review"; items: { good: boolean; t: string }[] } | null>(null);
  const [useExp, setUseExp] = useState<Record<string, string[]>>({});
  const [preview, setPreview] = useState(false);
  const qid = letter.qs[i] ?? letter.qs[0];
  const q = Q(qid);
  const text = letter.answers[qid] ?? "";
  const pool = exps.filter((e) => letter.exps.includes(e.id));
  const mine = useExp[qid] ?? pool.map((e) => e.id);
  const filled = letter.qs.filter((x) => letter.answers[x]?.trim()).length;
  const update = (patch: Partial<Letter>) => {
    setLetter({ ...letter, ...patch, edited: today() });
    setSaved(false);
  };
  const go = (k: number) => {
    setI(k);
    setAi(null);
    window.scrollTo({ top: 0 });
  };
  const aiBtn = "flex h-11 items-center gap-1 rounded-xl bg-baro-blue-50 px-3.5 text-body-2 font-semibold text-baro-blue disabled:bg-slate-100 disabled:font-medium disabled:text-slate-500";

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-white zz-tight">
      <header className="sticky top-0 z-30 bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <BackButton fallback="/zz-home/final/resume" label="이력서" />
          <span className="text-body-3 text-slate-600">{saved ? "저장됨" : "저장하지 않은 내용이 있어요"}</span>
        </div>
        <div className="px-5 pb-1">
          <input value={letter.title} onChange={(e) => update({ title: e.target.value })} placeholder="제목을 입력해주세요" aria-label="자기소개서 제목" className="w-full text-title-3 font-bold text-slate-900 outline-none" />
        </div>
        {/* 문항은 번호 동그라미로 한 줄에(12/9). 채운 문항은 파란 체크, 지금 문항은 진한 테두리. 오른쪽에 채운 수 */}
        <div className="flex items-center gap-3 border-b border-border px-5 py-3">
          <ol className="flex flex-1 flex-wrap gap-1.5">
            {letter.qs.map((id, k) => {
              const on = k === i;
              const done = Boolean(letter.answers[id]?.trim());
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={on ? "step" : undefined}
                    aria-label={`${k + 1}번 ${Q(id).short}${done ? " 채움" : ""}`}
                    onClick={() => go(k)}
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full text-body-2 font-semibold",
                      done ? "bg-baro-blue text-white" : "bg-slate-100 text-slate-600",
                      on && "ring-2 ring-slate-800 ring-offset-2",
                    )}
                  >
                    {done ? <Check className="size-5" strokeWidth={2.8} aria-hidden /> : k + 1}
                  </button>
                </li>
              );
            })}
          </ol>
          <span className="shrink-0 text-body-2 font-semibold text-slate-800">
            <span className="text-baro-blue">{filled}</span> / {letter.qs.length} 채움
          </span>
        </div>
      </header>

      <div key={qid} className="zz-swap px-5 pt-5 pb-6">
        <p className="text-body-2 font-medium text-slate-600">
          {i + 1}번 · {q.short}
        </p>
        <h1 className="mt-1 text-title-3 font-semibold break-keep text-slate-900">{q.text}</h1>
        <textarea
          value={text}
          onChange={(e) => update({ answers: { ...letter.answers, [qid]: e.target.value.slice(0, q.limit) } })}
          rows={8}
          placeholder="이 질문에 대한 답변을 작성해주세요."
          className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400"
        />
        <p className="mt-1 text-right text-body-3 text-slate-600 tabular-nums">
          {text.length.toLocaleString("ko-KR")} / {q.limit.toLocaleString("ko-KR")}자
        </p>
        {/* 빈 문항이면 AI 초안이 첫 할 일이라 크게, 쓴 뒤에는 작은 단추 둘(12/9) */}
        {!text.trim() && !ai ? (
          <button
            type="button"
            disabled={!mine.length}
            onClick={() => setAi({ kind: "draft", text: draftFrom(pool.filter((e) => mine.includes(e.id))) })}
            className="mt-2 flex h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-100 disabled:text-slate-500"
          >
            <Sparkles className="size-5" aria-hidden />
            내 경험으로 AI 초안 만들기
          </button>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={aiBtn} disabled={!mine.length} onClick={() => setAi({ kind: "draft", text: draftFrom(pool.filter((e) => mine.includes(e.id))) })}>
              <Sparkles className="size-4" aria-hidden />
              AI 초안 다시 만들기
            </button>
            <button type="button" className={aiBtn} disabled={!text.trim()} onClick={() => setAi({ kind: "review", items: reviewOf(text) })}>
              AI로 다듬기
            </button>
          </div>
        )}
        {ai && (
          <div className="mt-3 rounded-xl bg-baro-blue-50 px-4 py-3.5">
            <p className="flex items-center gap-1 text-body-3 font-semibold text-baro-blue">
              <Sparkles className="size-4" aria-hidden />
              {ai.kind === "draft" ? "AI가 쓴 초안이에요" : "AI가 읽어 봤어요"}
            </p>
            {ai.kind === "draft" ? (
              <>
                <p className="mt-1.5 text-body-2 break-keep text-slate-900">{ai.text}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setAi(null)} className="h-11 rounded-xl border border-slate-300 bg-white text-body-2 font-medium text-slate-800">
                    닫기
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      update({ answers: { ...letter.answers, [qid]: ai.text.slice(0, q.limit) } });
                      setAi(null);
                    }}
                    className="h-11 rounded-xl bg-baro-blue text-body-2 font-semibold text-white"
                  >
                    적용
                  </button>
                </div>
              </>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {ai.items.map((r) => (
                  <li key={r.t} className="flex gap-2 text-body-2 break-keep text-slate-900">
                    <span className={cn("shrink-0 font-semibold", r.good ? "text-baro-blue-600" : "text-slate-600")}>{r.good ? "잘함" : "보완"}</span>
                    {r.t}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <section className="mt-7 [html[data-zz-big]_&]:mt-6">
          <h2 className="text-body-1 font-semibold text-slate-900">이 문항에 쓸 내 경험</h2>
          <p className="mt-1 text-body-2 break-keep text-slate-600">
            {pool.length ? "고른 경험을 재료로 AI가 초안을 써요. 이 문항과 안 맞는 것은 빼 주세요." : "따로 적어 둔 경험이 없으면 이력서에 쓰신 경력을 재료로 초안을 만들어 드려요."}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {pool.map((e) => {
              const on = mine.includes(e.id);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setUseExp({ ...useExp, [qid]: on ? mine.filter((x) => x !== e.id) : [...mine, e.id] })}
                    className={cn("flex h-11 items-center gap-1.5 rounded-full border px-4 text-body-2", on ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-600")}
                  >
                    {on && <Check className="size-4" aria-hidden />}
                    {e.title}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {i < letter.qs.length - 1 && (
          <button type="button" onClick={() => go(i + 1)} className="mt-8 flex h-12 w-full items-center justify-center gap-1 rounded-xl [html[data-zz-big]_&]:mt-6 bg-slate-100 text-body-1 font-medium text-slate-800">
            다음 문항
            <ChevronRight className="size-5" aria-hidden />
          </button>
        )}
      </div>

      <div aria-hidden className="h-[calc(5rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-xl px-5 pt-2.5 pb-3">
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => setPreview(true)} className="h-13 rounded-xl border border-slate-300 px-5 text-body-1 font-medium text-slate-800">
              미리보기
            </button>
            <button type="button" disabled={saved} onClick={() => setSaved(true)} className="h-13 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
              {saved ? "저장했어요" : "저장하기"}
            </button>
          </div>
        </div>
      </div>

      {preview && (
        <SheetFrame page label="미리보기" onClose={() => setPreview(false)}>
          {(close) => (
            <>
              <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
                <h2 className="text-body-1 font-semibold text-slate-900">미리보기</h2>
                <button type="button" aria-label="닫기" onClick={close} className="flex size-12 items-center justify-center text-slate-800">
                  <X className="size-6" aria-hidden />
                </button>
              </div>
              <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pb-8">
                <p className="text-title-2 font-bold break-keep text-slate-900">{letter.title || "제목 없는 자기소개서"}</p>
                {letter.qs.map((id, k) => (
                  <section key={id} className="mt-6 border-t border-slate-200 pt-5">
                    <h3 className="text-body-1 font-semibold break-keep text-slate-900">
                      {k + 1}. {Q(id).text}
                    </h3>
                    <p className={cn("mt-2 text-body-2 break-keep whitespace-pre-line", letter.answers[id]?.trim() ? "text-slate-800" : "text-slate-400")}>{letter.answers[id]?.trim() || "아직 쓰지 않은 문항이에요."}</p>
                  </section>
                ))}
              </div>
            </>
          )}
        </SheetFrame>
      )}
    </div>
  );
}
