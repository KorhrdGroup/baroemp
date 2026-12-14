"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Ellipsis, PenLine, Plus, Trash2, X } from "lucide-react";
import { AppFlatArt } from "./app-template-art";
import { cn } from "@/lib/utils";
import type { ExperienceBankItem } from "@/types";
import { coverLetterDoneText, experienceLeft, kstDotDate } from "@/lib/app-shell/resume-view";
import {
  createExperienceBankItemAction,
  deleteExperienceBankItemAction,
  updateExperienceBankItemAction,
} from "@/features/experience-bank/experience-bank-actions";
import { deleteCoverLetterAction } from "@/features/cover-letter/cover-letter-actions";
import { AppSheet } from "./app-sheet";

/*
  앱 이력서 탭 아래 두 구역(확정안 cover-letter.tsx NewRow · CoverLetterSection · ExperienceBank · ExperienceSheet · ExperienceView, 12/9 10차).
  - 내 자기소개서: 카드(보라 그림 · 남은 문항 딱지 · 고친 날 · ⋯ 삭제) → "이어서 쓰기"(/cover-letter/[id]/edit) · "새 자기소개서 만들기"(/cover-letter/new).
    같은 주소가 앱에서는 앱 자기소개서 화면(app-cover-letter-new · app-cover-letter-edit, 10차 2단계)을 그린다. 삭제는 웹 목록 ⋯ 와 같은 액션(deleteCoverLetterAction).
  - 내 경험뱅크: 회색 전구 줄(덜 채운 경험은 남은 칸) → 경험 보기 시트(이 경험으로 자기소개서 쓰기 · 고치기 · 지우기)
    · 경험 더하기 시트(한 화면에 질문 하나, 파란 진행 막대, 칸마다 예시 단추, 둘째 칸부터 "여기까지 저장")
  저장 · 지우기는 웹 경험뱅크와 같은 액션(create · update · deleteExperienceBankItemAction, 본인 것만).
*/

/* 새로 만들기 그림(12/11): 공고 카드 직종 그림(app-job-map-parts MapCategoryIcon)과 같은 3색 · 바탕 없이 그림만 */
const INK = "#4A515E";
const SOFT = "#CED3DA";
const POINT = "#2469FF";
const NEW_ART = {
  // 이력서: 종이 + 파란 더하기
  resume: (
    <>
      <rect x="3.5" y="2.5" width="14" height="18" rx="2.5" fill={SOFT} />
      <rect x="6.5" y="6" width="5" height="5" rx="1.2" fill={INK} />
      <path d="M6.5 14h8M6.5 17h5" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="17.5" cy="17.5" r="5" fill={POINT} />
      <path d="M17.5 15v5M15 17.5h5" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" />
    </>
  ),
  // 자기소개서: 글 줄이 있는 종이 + 파란 연필
  cover: (
    <>
      <rect x="3.5" y="2.5" width="14" height="18" rx="2.5" fill={SOFT} />
      <path d="M6.5 7h8M6.5 10.5h8M6.5 14h4.5" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13.2 20.8l.7-3.3 6.4-6.4a1.7 1.7 0 0 1 2.4 2.4l-6.4 6.4z" fill={POINT} />
    </>
  ),
};

/** 새로 만들기 줄(위 작은 파란 글씨 · 아래 굵은 이름 · ›). 상한이면 잠그고 이유를 위 줄에 */
export function NewRow({ art, href, top, title, locked = false, lockedText }: { art: keyof typeof NEW_ART; href: string; top: string; title: string; locked?: boolean; lockedText?: string }) {
  const inner = (
    <>
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className="size-9 shrink-0">
        {NEW_ART[art]}
      </svg>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-body-3 font-semibold text-balance break-keep", locked ? "text-slate-600" : "text-baro-blue-600")}>{locked ? lockedText : top}</span>
        <span className="block text-body-1 font-semibold text-slate-900">{title}</span>
      </span>
      {!locked && <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />}
    </>
  );
  // 큰 글씨: 양옆 24→20px(확정안 큰 글씨 여백 .p-6 과 같은 비율)
  const cls = "flex items-center gap-3.5 rounded-card bg-white px-6 py-5 [html[data-ah-big]_&]:px-5";
  return locked ? (
    <div aria-disabled className={cn(cls, "opacity-70")}>
      {inner}
    </div>
  ) : (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  );
}

export interface AppCoverLetterRow {
  id: string;
  title: string;
  /** 담은 문항 수 · 쓴 문항 수 */
  total: number;
  filled: number;
  updatedAt: string;
}

export function CoverLetterSection({ letters, atLimit, limitText }: { letters: AppCoverLetterRow[]; atLimit: boolean; limitText: string }) {
  const router = useRouter();
  // 지우면 화면에서 먼저 빼고(useOptimistic) 서버가 /resume 을 다시 그린다. 실패하면 돌아오고 알림
  const [shown, hide] = useOptimistic(letters, (list: AppCoverLetterRow[], id: string) => list.filter((l) => l.id !== id));
  const [, startDelete] = useTransition();
  const [menu, setMenu] = useState<AppCoverLetterRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const remove = (id: string) => {
    setNotice(null);
    startDelete(async () => {
      hide(id);
      try {
        await deleteCoverLetterAction(id);
        router.refresh();
      } catch {
        setNotice("자기소개서를 지우지 못했어요. 잠시 뒤 다시 해 주세요.");
      }
    });
  };
  return (
    <section>
      <h3 className="px-1 pb-4 text-title-3 font-bold tracking-[-0.01em] text-slate-900">
        내 자기소개서 <span className="font-medium text-slate-600">{shown.length}</span>
      </h3>
      {notice && (
        <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-body-2 font-medium text-baro-danger">
          {notice}
        </p>
      )}
      <ul className="space-y-4">
        {shown.map((l) => {
          const chip = coverLetterDoneText(l.total, l.filled);
          return (
            <li key={l.id} className="rounded-card bg-white p-6">
              {/* 이력서 카드와 같은 모양. 자기소개서는 보라 그림 */}
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-body-3 font-semibold", chip.done ? "bg-blue-50 text-baro-blue" : "bg-slate-100 text-slate-700")}>{chip.text}</span>
                  <span className={cn("mt-1.5 block text-body-1 font-semibold break-keep", l.title ? "text-slate-900" : "text-slate-600")}>{l.title || "제목 없는 자기소개서"}</span>
                  <span className="mt-0.5 block text-body-2 text-slate-600">{kstDotDate(l.updatedAt)} 고침</span>
                </span>
                {/* ⋯ 삭제(이력서 카드와 같은 자리 · 웹 목록 ⋯ 와 같은 일) */}
                <button type="button" onClick={() => setMenu(l)} aria-label={`${l.title || "제목 없는 자기소개서"} 메뉴`} className="-mt-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-500">
                  <Ellipsis className="size-5" aria-hidden />
                </button>
              </div>
              <Link
                href={`/cover-letter/${l.id}/edit`}
                className={cn("mt-5 flex h-12 items-center justify-center rounded-xl text-body-1 font-semibold", chip.done ? "border border-slate-300 text-slate-900" : "bg-baro-blue text-white")}
              >
                이어서 쓰기
              </Link>
            </li>
          );
        })}
        <li>
          <NewRow art="cover" href="/cover-letter/new" top="적어 둔 내 경험에서 골라 채워요" title="새 자기소개서 만들기" locked={atLimit} lockedText={limitText} />
        </li>
      </ul>
      {menu && <CoverLetterMenu title={menu.title || "제목 없는 자기소개서"} onClose={() => setMenu(null)} onDelete={() => remove(menu.id)} />}
    </section>
  );
}

/** 자기소개서 ⋯ 메뉴(이력서 ⋯ 메뉴와 같은 모양, 대표가 없어 삭제만). 되돌릴 수 없어 한 번 더 묻는다 */
function CoverLetterMenu({ title, onClose, onDelete }: { title: string; onClose: () => void; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <AppSheet label={`${title} 메뉴`} onClose={onClose} className="px-5 pt-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <p className="px-1 text-body-1 font-semibold break-keep text-slate-900">{title}</p>
          {asking ? (
            <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3">
              <p className="text-body-2 font-semibold break-keep text-slate-900">이 자기소개서를 지울까요? 지우면 되돌릴 수 없어요.</p>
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
            <ul className="mt-3 divide-y divide-slate-100">
              <li>
                <button type="button" onClick={() => setAsking(true)} className="flex min-h-15 w-full items-center gap-3 px-1 text-left text-body-1 font-medium text-red-600">
                  <Trash2 className="size-5 shrink-0" aria-hidden />
                  삭제
                </button>
              </li>
            </ul>
          )}
          <button type="button" onClick={close} className="mt-3 h-14 w-full rounded-xl bg-slate-100 text-body-1 font-medium text-slate-800">
            닫기
          </button>
        </>
      )}
    </AppSheet>
  );
}

/* ───────── 경험뱅크 ───────── */

type ExpKey = "title" | "situation" | "task" | "action" | "result";
/** 질문 · 예시는 웹 experience-form-dialog 와 같은 말. picks: 누르면 칸에 들어가는 예시(확정안 12/9) */
const EXP_FIELDS: { key: ExpKey; q: string; ex: string; picks: string[] }[] = [
  { key: "title", q: "이 경험을 뭐라고 부르면 좋을까요?", ex: "예: 치매 어르신과 신뢰 쌓기", picks: ["어르신과 신뢰 쌓기", "고객 불만 줄이기", "새 동료 가르치기", "바쁜 날 일 나눠 맡기"] },
  { key: "situation", q: "어떤 상황이었나요?", ex: "예: 요양원에서 낯을 많이 가리시는 어르신을 맡게 됐어요", picks: ["낯을 많이 가리시는 어르신을 맡게 됐어요", "같은 불만이 자꾸 되풀이됐어요", "갑자기 일손이 모자랐어요"] },
  { key: "task", q: "어떤 역할을 맡았나요?", ex: "예: 어르신이 식사와 활동에 잘 참여하시도록 돕는 일", picks: ["어르신의 식사와 활동을 돕는 일을 맡았어요", "민원 응대를 맡았어요", "새로 온 동료를 가르치는 일을 맡았어요"] },
  { key: "action", q: "무엇을 했나요?", ex: "예: 매일 같은 시간에 말을 걸고, 좋아하시는 노래를 함께 불렀어요", picks: ["매일 같은 시간에 먼저 말을 걸었어요", "자주 생기는 일을 정리해 순서를 만들었어요", "동료와 일을 나눠 맡았어요"] },
  { key: "result", q: "결과는 어땠나요?", ex: "예: 한 달 뒤 먼저 웃으며 인사해 주셨어요", picks: ["먼저 웃으며 인사해 주셨어요", "같은 민원이 눈에 띄게 줄었어요", "마감 날짜를 지켰어요"] },
];

export function ExperienceBank({ initialItems }: { initialItems: ExperienceBankItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<ExperienceBankItem | null>(null);
  const [editing, setEditing] = useState<ExperienceBankItem | null>(null);
  return (
    <section>
      <div className="flex items-center justify-between px-1 pb-1.5">
        <h3 className="text-title-3 font-bold tracking-[-0.01em] text-slate-900">
          내 경험 모음 <span className="font-medium text-slate-600">{items.length}</span>
        </h3>
        <button type="button" onClick={() => setAdding(true)} className="-mr-1 flex h-10 items-center gap-0.5 px-1 text-body-2 font-medium text-slate-700">
          <Plus className="size-4" aria-hidden />
          경험 더하기
        </button>
      </div>
      <p className="px-1 pb-4 text-body-2 break-keep text-slate-600">여기 적어 둔 경험은 자기소개서 문항을 쓸 때 그대로 불러와 쓸 수 있어요.</p>
      {items.length === 0 ? (
        // 확정안에 없는 빈 모양: 흰 카드가 텅 비어 보이지 않게 첫 경험을 권한다
        <button type="button" onClick={() => setAdding(true)} className="flex min-h-18 w-full items-center gap-3.5 rounded-card bg-white px-6 py-4.5 text-left [html[data-ah-big]_&]:px-5">
          {/* 12/11: 회색 칸 속 전구 → 3색 전구 그림(바탕 없이) */}
          <AppFlatArt name="idea" className="size-9" />
          <span className="min-w-0 flex-1 text-body-1 font-medium break-keep text-slate-700">아직 적어 둔 경험이 없어요. 첫 경험을 적어 볼까요?</span>
          <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
        </button>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-card bg-white">
          {items.map((e) => {
            const left = experienceLeft(e);
            return (
              <li key={e.id}>
                <button type="button" onClick={() => setOpen(e)} className="flex min-h-18 w-full items-center gap-3.5 px-6 py-4.5 text-left [html[data-ah-big]_&]:px-5">
                  {/* 12/11: 경험마다 붙던 전구 칸은 뺐다(꾸밈뿐) */}
                  <span className="min-w-0 flex-1">
                    {/* 큰 글씨(확정안 12/9): 경험 이름이 "…"로 잘리지 않게 줄을 바꾼다 */}
                    <span className="block truncate text-body-1 font-semibold text-slate-900 [html[data-ah-big]_&]:break-keep [html[data-ah-big]_&]:whitespace-normal [html[data-ah-big]_&]:[overflow-wrap:anywhere]">{e.title}</span>
                    <span className="block text-body-3 text-slate-600">
                      {/* 다 채운 경험은 날짜만, 덜 채웠으면 남은 칸도 */}
                      {/* 큰 글씨: 남은 칸 · 고친 날을 한 줄씩(점이 줄 끝에 매달리지 않게 뺀다) */}
                      {left > 0 && (
                        <span className="font-semibold text-slate-800 [html[data-ah-big]_&]:block">
                          {left}칸 남음<span className="[html[data-ah-big]_&]:hidden"> · </span>
                        </span>
                      )}
                      {kstDotDate(e.updatedAt)} 고침
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {adding && <ExperienceSheet onClose={() => setAdding(false)} onSaved={(e) => setItems((xs) => [e, ...xs])} />}
      {editing && <ExperienceSheet initial={editing} onClose={() => setEditing(null)} onSaved={(e) => setItems((xs) => xs.map((x) => (x.id === e.id ? e : x)))} />}
      {open && (
        <ExperienceView
          exp={open}
          onClose={() => setOpen(null)}
          onEdit={() => setEditing(open)}
          onDeleted={() => setItems((xs) => xs.filter((x) => x.id !== open.id))}
        />
      )}
    </section>
  );
}

/** 경험 더하기 · 고치기: 한 화면에 질문 하나(웹 다섯 칸). 제목만 있어도 저장. 앱 새 자기소개서의 "+ 경험 더하기"도 이것 */
export function ExperienceSheet({ initial, onClose, onSaved }: { initial?: ExperienceBankItem; onClose: () => void; onSaved: (e: ExperienceBankItem) => void }) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Record<ExpKey, string>>({
    title: initial?.title ?? "",
    situation: initial?.situation ?? "",
    task: initial?.task ?? "",
    action: initial?.action ?? "",
    result: initial?.result ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const f = EXP_FIELDS[step];
  const last = step === EXP_FIELDS.length - 1;
  const heading = initial ? "내 경험 고치기" : "내 경험 더하기";
  return (
    <AppSheet page label={heading} locked={saving} onClose={onClose}>
      {(close) => {
        const finish = () => {
          if (!draft.title.trim()) {
            setStep(0);
            setError("저장하려면 경험 제목을 적어 주세요.");
            return;
          }
          setError(null);
          startSave(async () => {
            try {
              const input = { title: draft.title.trim(), situation: draft.situation, task: draft.task, action: draft.action, result: draft.result };
              const saved = initial ? await updateExperienceBankItemAction(initial.id, input) : await createExperienceBankItemAction(input);
              if (!saved) throw new Error("경험을 찾을 수 없어요.");
              onSaved(saved);
              close();
            } catch (err) {
              // 운영에서는 서버 오류 글이 영어 안내로 바뀌므로 같은 한국어 안내로
              console.error(err);
              setError("저장하지 못했어요. 잠시 뒤 다시 해 주세요.");
            }
          });
        };
        return (
          <>
            <div className="mx-auto w-full max-w-xl shrink-0 pt-[env(safe-area-inset-top)]">
              <div className="flex h-14 items-center justify-between pr-2 pl-5">
                <h2 className="text-body-1 font-semibold text-slate-900">{heading}</h2>
                <button type="button" aria-label="닫기" onClick={close} disabled={saving} className="flex size-12 items-center justify-center text-slate-800">
                  <X className="size-6" aria-hidden />
                </button>
              </div>
              {/* 파란 진행 막대(12/9) */}
              <div className="flex items-center gap-3 px-5">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <span className="block h-full rounded-full bg-baro-blue transition-[width] duration-300" style={{ width: `${((step + 1) / EXP_FIELDS.length) * 100}%` }} />
                </span>
                <span className="text-body-3 font-medium text-slate-600">
                  {step + 1} / {EXP_FIELDS.length}
                </span>
              </div>
            </div>
            <div key={step} className="ah-swap mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pt-8 [html[data-ah-big]_&]:pt-6">
              <h3 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{f.q}</h3>
              <textarea
                autoFocus
                value={draft[f.key]}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                rows={step ? 4 : 2}
                maxLength={step ? 1000 : 100}
                placeholder={f.ex}
                aria-label={f.q}
                className="mt-5 w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400"
              />
              {error ? (
                <p role="alert" className="mt-2 text-body-2 font-medium text-baro-danger">
                  {error}
                </p>
              ) : (
                <p className="mt-2 text-body-2 text-slate-600">{step ? "떠오르지 않으면 비워 두고 넘어가도 괜찮아요." : "제목만 써도 저장돼요. 나머지는 나중에 채워도 괜찮아요."}</p>
              )}
              <p className="mt-6 text-body-2 font-semibold text-slate-700">이렇게 써 볼 수도 있어요</p>
              <ul className="mt-2 flex flex-wrap gap-2 pb-4">
                {f.picks.map((p) => (
                  <li key={p}>
                    <button type="button" onClick={() => setDraft({ ...draft, [f.key]: p })} className="rounded-full border border-slate-300 px-3.5 py-2 text-left text-body-2 font-medium break-keep text-slate-800">
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {/* 둘째 칸부터는 남은 칸을 건너뛰고 바로 저장 */}
            {step > 0 && !last && (
              <div className="mx-auto w-full max-w-xl shrink-0 px-5">
                <button type="button" onClick={finish} disabled={saving} className="h-11 w-full text-body-2 font-semibold text-slate-600 underline underline-offset-4">
                  여기까지 저장하고 나머지는 나중에
                </button>
              </div>
            )}
            <div className="mx-auto grid w-full max-w-xl shrink-0 grid-cols-[auto_1fr] gap-2 px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button type="button" disabled={!step || saving} onClick={() => setStep(step - 1)} className={cn("h-14 rounded-xl border border-slate-300 px-6 text-body-1 font-medium text-slate-800", !step && "invisible")}>
                이전
              </button>
              <button
                type="button"
                disabled={!draft.title.trim() || saving}
                aria-busy={saving}
                onClick={() => (last ? finish() : setStep(step + 1))}
                className="h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
              >
                {saving ? "저장하는 중…" : last ? (initial ? "고친 내용 저장하기" : "경험 저장하기") : "다음"}
              </button>
            </div>
          </>
        );
      }}
    </AppSheet>
  );
}

/** 경험 보기: 네 칸 내용 · 이 경험으로 자기소개서 쓰기 · 고치기 · 지우기(한 번 더 묻는다) */
function ExperienceView({ exp, onClose, onEdit, onDeleted }: { exp: ExperienceBankItem; onClose: () => void; onEdit: () => void; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  return (
    <AppSheet label={exp.title} locked={deleting} onClose={onClose} className="max-h-[85dvh] overflow-y-auto px-5 pt-7 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          {/* 오른쪽 위 X: 내용이 길어 아래 단추까지 내려가지 않아도 닫게(다른 앱 시트와 같은 자리 · 크기) */}
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-body-3 font-medium text-slate-600">내 경험</p>
              <h2 className="mt-1 text-title-3 font-semibold break-keep text-slate-900">{exp.title}</h2>
            </div>
            <button type="button" aria-label="닫기" onClick={close} disabled={deleting} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <ol className="mt-5 space-y-4">
            {EXP_FIELDS.slice(1).map((f, i) => (
              <li key={f.key}>
                <p className="text-body-2 font-medium text-slate-600">
                  {i + 1}. {f.q}
                </p>
                <p className={cn("mt-1 text-body-1 break-keep whitespace-pre-line", exp[f.key]?.trim() ? "text-slate-900" : "text-slate-400")}>{exp[f.key]?.trim() || "아직 안 썼어요"}</p>
              </li>
            ))}
          </ol>
          {/* 앱 새 자기소개서가 이 경험만 골라 둔 채로 시작한다(?exp=, 웹 작성 시작 화면은 이 값을 읽지 않고 전부 골라 둔다) */}
          <Link href={`/cover-letter/new?exp=${encodeURIComponent(exp.id)}`} className="mt-7 flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white [html[data-ah-big]_&]:mt-5">
            <PenLine className="size-5" aria-hidden />
            이 경험으로 자기소개서 쓰기
          </Link>
          {asking ? (
            <div className="mt-2 rounded-xl bg-rose-50 px-4 py-3">
              <p className="text-body-2 font-semibold break-keep text-slate-900">이 경험을 지울까요? 지우면 되돌릴 수 없어요.</p>
              <p className="mt-0.5 text-body-3 break-keep text-slate-600">이 경험을 넣어 쓴 자기소개서 내용은 그대로 남아요.</p>
              {error && (
                <p role="alert" className="mt-2 text-body-2 font-medium text-baro-danger">
                  {error}
                </p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" disabled={deleting} onClick={() => setAsking(false)} className="h-12 rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800">
                  그만두기
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  aria-busy={deleting}
                  onClick={() =>
                    startDelete(async () => {
                      try {
                        setError(null);
                        await deleteExperienceBankItemAction(exp.id);
                        onDeleted();
                        close();
                      } catch {
                        setError("지우지 못했어요. 잠시 뒤 다시 해 주세요.");
                      }
                    })
                  }
                  className="h-12 rounded-xl bg-rose-600 text-body-1 font-semibold text-white"
                >
                  {deleting ? "지우는 중…" : "지우기"}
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
    </AppSheet>
  );
}
