"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Download, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AiReportBox } from "@/features/ai-report/ai-report-box";
import type { CoverLetterDetail, CoverLetterSection, ExperienceBankItem } from "@/types";
import { questionHeading } from "@/lib/cover-letter/questions";
import { canMakeDraft, charCountText, coverSavePayload, experiencePool, reviewLines, writtenCount } from "@/lib/app-shell/cover-letter-view";
import { generateCoverLetterDraftAiAction, reviewCoverLetterSectionAiAction, saveCoverLetterAction } from "@/features/cover-letter/cover-letter-actions";
import { AppSheet } from "./app-sheet";
import { CoverLetterPreview } from "@/features/cover-letter/cover-letter-preview";
import { APP_PDF_WORKING, saveAppPdf } from "./app-pdf";
import { useAiConsent } from "@/features/ai-consent/ai-consent-dialog";

/*
  앱 자기소개서 고치기(확정안 cover-letter.tsx CoverLetterEdit, 12/9 59a672e). (site)/cover-letter/[id]/edit/page.tsx 가 앱 요청일 때만 그린다. 웹 편집기는 그대로.
  - 머리(위로 밀어도 남음): ← 이력서 · 저장 상태, 제목, 문항 번호 동그라미(채운 문항은 파란 체크, 지금 문항은 진한 테두리) · "n / N 채움"
  - 한 번에 한 문항: 번호 · 짧은 이름, 문항 원문, 답 칸, 글자 수
    빈 문항은 큰 "내 경험으로 AI 초안 만들기", 쓴 뒤에는 작은 "AI 초안 다시 만들기" · "AI로 다듬기"
    AI 초안은 연한 파란 상자에 닫기 · 적용, 다듬기는 잘함 · 보완 줄
  - 이 문항에 쓸 내 경험(알약, 이 문항과 안 맞는 것은 뺀다)
  - 아래 붙은 줄: 미리보기(화면 전체 판, 아래 PDF로 저장) · 저장하고 다음 문항(고친 게 없으면 "다음 문항"), 마지막 문항은 저장하고 마치기 → 이력서 탭(12/10)
  저장 · AI 초안 · AI 다듬기는 웹 편집기와 같은 액션(saveCoverLetterAction · generateCoverLetterDraftAiAction · reviewCoverLetterSectionAiAction, 본인 것만).
  AI 는 웹처럼 먼저 저장한 뒤 부른다. 재료 경험은 작성 시작 때 고른 것(없으면 경험뱅크 전체), 다 빼면 초안 단추가 눌리지 않는다.
  확정안에 없는 웹 기능(문항 바꾸기 · 더하기 · 지우기 · 순서 바꾸기, 다듬기 뒤 비슷한 지원자 비교, 경험뱅크 관리 링크)은 앱에서 뺐다 — 웹 편집에서 한다.
  PDF: 앱 웹뷰는 window.print 를 받지 않아 saveAppPdf(app-pdf.ts)로 연다(앱 이력서와 같다) — 새 앱 빌드는 앱 인쇄창
  (웹 편집기와 같은 인쇄 전용 사본 CoverLetterPreview, 지금 적은 값), 옛 빌드는 휴대폰 브라우저의 인쇄 화면(저장된 값).
*/

/** k: AI 를 부른 문항 번호. 기다리는 동안 다른 문항으로 옮겨도 결과는 그 문항에만 보이고 그 문항에만 넣는다 */
type Ai = { k: number } & ({ kind: "draft"; text: string; prompts: string[] } | { kind: "review"; items: { good: boolean; text: string }[] });

const sortSections = (s: CoverLetterSection[]) => [...s].sort((a, b) => a.orderIndex - b.orderIndex);

export function AppCoverLetterEdit({
  initialDetail,
  experienceBank,
  applicantName,
}: {
  initialDetail: CoverLetterDetail;
  /** 회원의 경험뱅크 전체(작성 시작 때 고른 것만 재료로 올린다) */
  experienceBank: ExperienceBankItem[];
  /** PDF 에 찍는 지원자 이름(웹 편집기와 같은 값: 연결된 이력서 이름 → 회원 이름) */
  applicantName?: string;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState(initialDetail);
  const [title, setTitle] = useState(initialDetail.coverLetter.title);
  const [sections, setSections] = useState(() => sortSections(initialDetail.sections));
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(coverSavePayload(initialDetail.coverLetter.id, initialDetail.coverLetter.title, sortSections(initialDetail.sections))));
  const [i, setI] = useState(0);
  const [ai, setAi] = useState<Ai | null>(null);
  const [busy, setBusy] = useState<"draft" | "review" | null>(null);
  const [useExp, setUseExp] = useState<Record<number, string[]>>({});
  const [preview, setPreview] = useState(false);
  // 마치기를 눌렀는데 비어 있는 문항 번호(0부터). 있으면 알림 팝업
  const [blank, setBlank] = useState<number[] | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  // 앱 인쇄창(새 앱 빌드)으로 찍을 인쇄 전용 사본(웹 편집기 currentPreviewDetail 과 같이 지금 적은 제목 · 문항)
  const [printCopy, setPrintCopy] = useState<CoverLetterDetail | null>(null);
  const [saving, startSave] = useTransition();
  const [, startAi] = useTransition();
  // AI 단추를 처음 누르면 외부 AI 전송 동의 시트(취소하면 null → 아무 일 없이 멈춘다)
  const consent = useAiConsent("app");

  const id = detail.coverLetter.id;
  const payload = coverSavePayload(id, title, sections);
  const dirty = JSON.stringify(payload) !== savedJson;
  const cur = sections[i] ?? sections[0];
  const text = cur?.content ?? "";
  const pool = experiencePool(experienceBank, detail.coverLetter.experienceBankIds);
  const mine = useExp[i] ?? pool.map((e) => e.id);
  const filled = writtenCount(sections);
  const draftOk = canMakeDraft(pool.length, mine.length);

  const setContent = (k: number, content: string) => setSections((xs) => xs.map((s, n) => (n === k ? { ...s, content } : s)));
  const go = (k: number) => {
    setI(k);
    // AI 결과는 그 문항에 묶여 있어(ai.k) 다른 문항을 오가도 지우지 않는다 — 돌아오면 다시 보인다. 결과를 닫거나 새로 부를 때만 지운다
    window.scrollTo({ top: 0 });
  };

  // 저장(웹 편집기 handleSave 와 같다). 문항은 서버가 새로 깔아 id 가 바뀌므로 돌려받은 값으로 바꾼다
  const save = async () => {
    const saved = await saveCoverLetterAction(payload);
    const ordered = sortSections(saved.sections);
    setDetail(saved);
    setSections(ordered);
    setSavedJson(JSON.stringify(coverSavePayload(saved.coverLetter.id, saved.coverLetter.title, ordered)));
    return saved;
  };
  /* 아래 큰 단추가 다음 할 일을 이끈다(12/10 피드백: "다음 문항"이 회색이라 안 보이고, 저장만 하고 멈춰 있었다).
     마지막 문항 전에는 "저장하고 다음 문항"(고친 게 없으면 "다음 문항"), 마지막 문항에서는 "저장하고 마치기"(고친 게 없으면 "마치기") */
  const last = i >= sections.length - 1;
  const onNext = () => {
    setMessage(null);
    if (!dirty) return go(i + 1);
    startSave(async () => {
      try {
        await save();
        go(i + 1);
      } catch (err) {
        console.error(err);
        setMessage({ text: "저장하지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      }
    });
  };
  // 마지막 문항의 "마치기": 고친 게 있으면 저장하고 이력서 탭으로 나간다. 목록이 새 내용으로 보이게 새로 읽는다
  // 빈 문항이 남았으면 나가기 전에 어디가 비었는지 알리고, 쓰러 갈지 그대로 마칠지 고르게 한다
  const leave = () => {
    router.push("/resume");
    router.refresh();
  };
  const onFinish = () => {
    setMessage(null);
    const empty = sections.flatMap((x, k) => (x.content?.trim() ? [] : [k]));
    startSave(async () => {
      try {
        if (dirty) await save();
        if (empty.length) setBlank(empty);
        else leave();
      } catch (err) {
        // 운영에서는 서버 오류 글이 영어 안내로 바뀌어 보이므로 늘 같은 한국어 안내를 띄운다
        console.error(err);
        setMessage({ text: "저장하지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      }
    });
  };

  const makeDraft = () => {
    if (!cur || !draftOk) return;
    const k = i;
    setMessage(null);
    setAi(null);
    setBusy("draft");
    startAi(async () => {
      try {
        if (dirty) await save();
        const res = await consent.withAiConsent(() =>
          generateCoverLetterDraftAiAction({
            coverLetterId: id,
            question: cur.question,
            questionType: cur.questionType,
            characterLimit: cur.characterLimit,
            candidateExperiences: pool
              .filter((e) => mine.includes(e.id))
              .map((e) => ({ title: e.title, situation: e.situation, task: e.task, action: e.action, result: e.result })),
          }),
        );
        if (!res) return;
        setAi({ k, kind: "draft", text: res.draft, prompts: res.missingInformationPrompts });
      } catch {
        setMessage({ text: "AI 초안을 만들지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      } finally {
        setBusy(null);
      }
    });
  };
  const review = () => {
    if (!cur || !text.trim()) return;
    const k = i;
    setMessage(null);
    setAi(null);
    setBusy("review");
    startAi(async () => {
      try {
        if (dirty) await save();
        const res = await consent.withAiConsent(() => reviewCoverLetterSectionAiAction({ coverLetterId: id, question: cur.question, content: text }));
        if (!res) return;
        setAi({ k, kind: "review", items: reviewLines(res) });
      } catch {
        setMessage({ text: "AI로 다듬지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      } finally {
        setBusy(null);
      }
    });
  };

  const working = busy !== null || saving;
  const aiBtn = "flex h-11 items-center gap-1 rounded-xl bg-baro-blue-50 px-3.5 text-body-2 font-semibold text-baro-blue disabled:bg-slate-100 disabled:font-medium disabled:text-slate-500";

  return (
    <>
      {/* ah-tight: 큰 글씨일 때 양옆 여백을 줄인다(globals.css, 확정안 입력 화면 zz-tight 와 같은 규칙) */}
      <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-white print:hidden">
        {/* 머리: 위로 밀어도 남는다. 앱 위쪽 줄이 비워 둔 상태바 자리를 흰색으로 덮는다(SELF_HEADED) */}
        <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-white pt-[env(safe-area-inset-top)]">
          <div className="flex h-14 items-center justify-between pr-5">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? router.back() : router.push("/resume"))}
              aria-label="뒤로, 이력서"
              className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800"
            >
              <ChevronLeft className="size-6" aria-hidden />
              이력서
            </button>
            {/* 좁은 폰 큰 글씨에서는 두 줄로 접혀도 오른쪽에 붙게 */}
            <span role="status" className="min-w-0 text-right text-body-3 text-slate-600">
              {saving ? "저장하는 중…" : dirty ? "저장하지 않은 내용이 있어요" : "저장됨"}
            </span>
          </div>
          <div className="px-5 pb-1">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              readOnly={working}
              maxLength={60}
              placeholder="제목을 입력해주세요"
              aria-label="자기소개서 제목"
              className="w-full text-title-3 font-bold text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>
          {/* 문항은 번호 동그라미로 한 줄에(12/9). 채운 문항은 파란 체크, 지금 문항은 진한 테두리. 오른쪽에 채운 수 */}
          <div className="flex items-center gap-3 border-b border-border px-5 py-3">
            {/* 큰 글씨(확정안 12/9): 번호 동그라미가 다음 줄로 넘어가지 않게 조금 작게 · 촘촘히 */}
            <ol className="flex flex-1 flex-wrap gap-2 [html[data-ah-big]_&]:gap-1.5">
              {sections.map((s, k) => {
                const on = k === i;
                const done = Boolean(s.content?.trim());
                return (
                  <li key={k}>
                    <button
                      type="button"
                      aria-current={on ? "step" : undefined}
                      aria-label={`${k + 1}번 ${questionHeading(s.questionType, s.question)}${done ? " 채움" : ""}`}
                      onClick={() => go(k)}
                      className={cn(
                        "flex size-10 items-center justify-center rounded-full text-body-2 font-semibold [html[data-ah-big]_&]:size-9",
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
              <span className="text-baro-blue">{filled}</span> / {sections.length} 채움
            </span>
          </div>
        </header>

        {cur ? (
          <div key={i} className="ah-swap px-5 pt-5 pb-6">
            <p className="text-body-2 font-medium text-slate-600">
              {i + 1}번 · {questionHeading(cur.questionType, cur.question)}
            </p>
            <h1 className="mt-1 text-title-3 font-semibold break-keep text-slate-900">{cur.question}</h1>
            <textarea
              value={text}
              onChange={(e) => setContent(i, e.target.value)}
              // 저장 · AI 앞 저장 동안 막는다(끝나면 서버 값으로 덮어써 그 사이 친 글자가 사라지지 않게)
              readOnly={working}
              maxLength={cur.characterLimit || undefined}
              rows={8}
              aria-label={`${i + 1}번 답변`}
              placeholder="이 질문에 대한 답변을 작성해주세요."
              className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400"
            />
            <p className="mt-1 text-right text-body-3 text-slate-600 tabular-nums">{charCountText(text.length, cur.characterLimit)}</p>

            {/* 빈 문항이면 AI 초안이 첫 할 일이라 크게, 쓴 뒤에는 작은 단추 둘(12/9) */}
            {!text.trim() && !(ai && ai.k === i) ? (
              <button
                type="button"
                disabled={!draftOk || working}
                aria-busy={busy === "draft"}
                onClick={makeDraft}
                className="mt-2 flex h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-100 disabled:text-slate-500"
              >
                <Sparkles className="size-5" aria-hidden />
                {busy === "draft" ? "AI가 초안을 쓰는 중…" : "내 경험으로 AI 초안 만들기"}
              </button>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={aiBtn} disabled={!draftOk || working} aria-busy={busy === "draft"} onClick={makeDraft}>
                  <Sparkles className="size-4" aria-hidden />
                  {busy === "draft" ? "쓰는 중…" : "AI 초안 다시 만들기"}
                </button>
                <button type="button" className={aiBtn} disabled={!text.trim() || working} aria-busy={busy === "review"} onClick={review}>
                  {busy === "review" ? "읽는 중…" : "AI로 다듬기"}
                </button>
              </div>
            )}
            {!draftOk && <p className="mt-2 text-body-3 break-keep text-slate-600">초안을 받으려면 아래에서 이 문항에 쓸 경험을 하나 이상 골라 주세요.</p>}

            {ai && ai.k === i && (
              <div className="mt-3 rounded-xl bg-baro-blue-50 px-4 py-3.5">
                <p className="flex items-center gap-1 text-body-3 font-semibold text-baro-blue">
                  <Sparkles className="size-4" aria-hidden />
                  {ai.kind === "draft" ? "AI가 쓴 초안이에요" : "AI가 읽어 봤어요"}
                </p>
                {ai.kind === "draft" ? (
                  <>
                    {ai.text && <p className="mt-1.5 text-body-2 break-keep whitespace-pre-line text-slate-900">{ai.text}</p>}
                    {/* 더 적으면 좋은 것(웹과 같은 내용) */}
                    {ai.prompts.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {ai.prompts.map((p) => (
                          <li key={p} className="flex gap-2 text-body-3 break-keep text-slate-700">
                            <span className="shrink-0 font-semibold text-slate-600">보완</span>
                            {p}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setAi(null)} className="h-11 rounded-xl border border-slate-300 bg-white text-body-2 font-medium text-slate-800">
                        닫기
                      </button>
                      <button
                        type="button"
                        disabled={!ai.text}
                        onClick={() => {
                          // 확정안처럼 글자 수 제한에 맞춰 넣는다(넘치면 칸이 maxLength 로 막혀 지우기만 되므로)
                          setContent(ai.k, cur.characterLimit ? ai.text.slice(0, cur.characterLimit) : ai.text);
                          setAi(null);
                        }}
                        className="h-11 rounded-xl bg-baro-blue text-body-2 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        적용
                      </button>
                    </div>
                  </>
                ) : ai.items.length ? (
                  <ul className="mt-1.5 space-y-1.5">
                    {ai.items.map((r) => (
                      <li key={`${r.good}-${r.text}`} className="flex gap-2 text-body-2 break-keep text-slate-900">
                        <span className={cn("shrink-0 font-semibold", r.good ? "text-baro-blue-600" : "text-slate-600")}>{r.good ? "잘함" : "보완"}</span>
                        {r.text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-body-2 text-slate-900">따로 고칠 곳을 찾지 못했어요.</p>
                )}
                {/* AI 결과 신고(스토어 정책). 문항을 바꾸면 새로 그려져 닫힌 상태로 돌아간다 */}
                <AiReportBox
                  key={`${ai.k}-${ai.kind}`}
                  feature={ai.kind === "draft" ? "cover_letter_draft" : "cover_letter_review"}
                  excerpt={ai.kind === "draft" ? ai.text : ai.items.map((r) => `${r.good ? "잘함" : "보완"}: ${r.text}`).join("\n")}
                  className="mt-2"
                />
              </div>
            )}

            <section className="mt-7 [html[data-ah-big]_&]:mt-6">
              <h2 className="text-body-1 font-semibold text-slate-900">이 문항에 쓸 내 경험</h2>
              <p className="mt-1 text-body-2 break-keep text-slate-600">
                {pool.length ? "고른 경험을 재료로 AI가 초안을 써요. 이 문항과 안 맞는 것은 빼 주세요." : "따로 적어 둔 경험이 없으면 이력서에 쓰신 경력을 재료로 초안을 만들어 드려요."}
              </p>
              {pool.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {pool.map((e) => {
                    const on = mine.includes(e.id);
                    return (
                      <li key={e.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => setUseExp({ ...useExp, [i]: on ? mine.filter((x) => x !== e.id) : [...mine, e.id] })}
                          className={cn("flex min-h-11 items-center gap-1.5 rounded-full border px-4 py-2 text-left text-body-2 break-keep", on ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-600")}
                        >
                          {on && <Check className="size-4 shrink-0" aria-hidden />}
                          {e.title}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

          </div>
        ) : (
          // 확정안에 없는 빈 모양: 문항이 하나도 없는 자기소개서(웹 편집에서 문항을 지운 경우)
          <p className="px-5 pt-8 text-body-1 break-keep text-slate-700">담긴 문항이 없어요. 문항은 웹 자기소개서 편집 화면에서 더할 수 있어요.</p>
        )}

        {/* 아래 고정 줄 높이만큼 비운다. 안내 · 실패 문구가 뜨면 줄이 그만큼 커진다.
            큰 글씨(12/9 잰 값): 가장 긴 PDF 안내가 320~430px 폭에서 3줄, 줄 높이 152px < 11rem(176px) 이라 같은 값으로 된다 */}
        <div aria-hidden className={cn(message ? "h-[calc(11rem+env(safe-area-inset-bottom))]" : "h-[calc(5.5rem+env(safe-area-inset-bottom))]")} />
        {/* 미리보기 · 저장. ah-detail: 포인트 알림이 이 줄 위로 */}
        <div className="ah-detail fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
          {message && (
            <p role={message.bad ? "alert" : "status"} className={cn("mx-auto max-w-xl px-5 pt-2.5 text-body-3 font-medium break-keep", message.bad ? "text-baro-danger" : "text-slate-600")}>
              {message.text}
            </p>
          )}
          <div className="mx-auto grid max-w-xl grid-cols-[auto_1fr] gap-2 px-5 pt-2.5 pb-3">
            <button type="button" onClick={() => setPreview(true)} className="h-13 rounded-xl border border-slate-300 px-5 text-body-1 font-medium text-slate-800">
              미리보기
            </button>
            {last ? (
              <button
                type="button"
                disabled={working}
                aria-busy={saving}
                onClick={onFinish}
                className="flex h-13 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
              >
                {!saving && <Check className="size-5" aria-hidden />}
                {saving ? "저장하는 중…" : dirty ? "저장하고 마치기" : "마치기"}
              </button>
            ) : (
              <button
                type="button"
                disabled={working}
                aria-busy={saving}
                onClick={onNext}
                className="flex h-13 items-center justify-center gap-1 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
              >
                {saving ? "저장하는 중…" : dirty ? "저장하고 다음 문항" : "다음 문항"}
                {!saving && <ChevronRight className="size-5" aria-hidden />}
              </button>
            )}
          </div>
        </div>

        {blank && (
          <div role="dialog" aria-modal="true" aria-labelledby="blank-title" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 px-6">
            <div className="w-full max-w-sm rounded-card bg-white p-6 text-center">
              <h2 id="blank-title" className="text-title-3 font-bold text-slate-900">아직 빈 문항이 있어요</h2>
              <p className="mt-2 text-body-2 break-keep text-slate-700">
                <span className="font-semibold text-slate-900">{blank.map((k) => `${k + 1}번`).join(" · ")}</span> 문항이 비어 있어요.
                <br />
                지금까지 쓴 내용은 저장했어요.
              </p>
              <button
                type="button"
                onClick={() => {
                  const k = blank[0];
                  setBlank(null);
                  go(k);
                }}
                className="mt-6 flex h-13 w-full items-center justify-center rounded-xl bg-baro-blue px-3 text-body-1 font-semibold text-white"
              >
                빈 문항 쓰러 가기
              </button>
              <button type="button" onClick={leave} className="mt-2 flex h-12 w-full items-center justify-center rounded-xl text-body-1 font-medium text-slate-700">
                나중에 쓸게요
              </button>
            </div>
          </div>
        )}
        {preview && (
          <AppSheet page label="미리보기" onClose={() => setPreview(false)}>
            {(close) => (
              <>
                <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
                  <h2 className="text-body-1 font-semibold text-slate-900">미리보기</h2>
                  <button type="button" aria-label="닫기" onClick={close} className="flex size-12 items-center justify-center text-slate-800">
                    <X className="size-6" aria-hidden />
                  </button>
                </div>
                <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pb-8">
                  <p className="text-title-2 font-bold break-keep text-slate-900">{title.trim() || "제목 없는 자기소개서"}</p>
                  {sections.map((s, k) => (
                    <section key={k} className="mt-6 border-t border-slate-200 pt-5">
                      <h3 className="text-body-1 font-semibold break-keep text-slate-900">
                        {k + 1}. {s.question}
                      </h3>
                      <p className={cn("mt-2 text-body-2 break-keep whitespace-pre-line", s.content?.trim() ? "text-slate-800" : "text-slate-400")}>{s.content?.trim() || "아직 쓰지 않은 문항이에요."}</p>
                    </section>
                  ))}
                </div>
                {/* 확정안에 더한 것: 웹 미리보기의 "PDF로 저장/인쇄"(앱 이력서 미리보기와 같은 자리 · 같은 방법) */}
                <div className="mx-auto w-full max-w-xl shrink-0 border-t border-border px-5 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    onClick={() => {
                      // 앱 웹뷰는 window.print 를 받지 않는다 — 새 앱 빌드는 앱 인쇄창, 옛 빌드는 휴대폰 브라우저(app-pdf.ts)
                      close();
                      const copy: CoverLetterDetail = { ...detail, coverLetter: { ...detail.coverLetter, title }, sections };
                      setMessage({ text: APP_PDF_WORKING });
                      void saveAppPdf({ kind: "cover-letter", id, name: title.trim() || "자기소개서", dirty, showCopy: () => setPrintCopy(copy) }).then((m) => setMessage(m));
                    }}
                    className="flex h-13 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800"
                  >
                    <Download className="size-5" aria-hidden />
                    PDF로 저장
                  </button>
                </div>
              </>
            )}
          </AppSheet>
        )}
      </div>
      {/* 인쇄 전용 사본(화면에는 안 보이고 인쇄 때만). 판 밖, 화면 흐름 안에 둔다(앱 이력서 AppResumePrintCopy 와 같다) */}
      {printCopy && (
        <div className="hidden print:block">
          <CoverLetterPreview detail={printCopy} applicantName={applicantName} />
        </div>
      )}
      {consent.dialog}
    </>
  );
}
