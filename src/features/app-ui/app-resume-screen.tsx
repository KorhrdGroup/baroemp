"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis, Eye, Star, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ExperienceBankItem, ResumeDetail } from "@/types";
import { agentShort, kstDotDate, mainFirst, resumeDoneText } from "@/lib/app-shell/resume-view";
import { changeResumeTemplateAction, deleteResumeAction, getMyResumeDetailAction, reviewResumeAiAction, setPrimaryResumeAction } from "@/features/resume/resume-actions";
import { AppArt } from "./app-art";
import { AppSheet } from "./app-sheet";
import { CoverLetterSection, ExperienceBank, NewRow, type AppCoverLetterRow } from "./app-resume-docs";
import { AppResumePrintCopy, AppResumePreviewSheet } from "./app-resume-preview";
import { APP_PDF_WORKING, saveAppPdf } from "./app-pdf";
import { AgentSheet, ResumePickSheet, ReviewSheet, ReviewWaiting, type AppAgent, type AppResumeItem, type ReviewOpen } from "./app-resume-review";
import { useAiConsent } from "@/features/ai-consent/ai-consent-dialog";
import { isAiConsentRequired } from "@/lib/ai/ai-consent";

/** 점검이 끝나면 100% 를 보이는 시간 */
const REVIEW_HOLD_MS = 800;

/*
  앱 이력서 탭 화면(확정안 resume.tsx ResumeHome · ResumeMenu, 12/9 c821884 · 17a2ee6 · 05cbe78). 데이터는 app-resume.tsx 가 모아 준다.
  - 넓은 간격(구역 사이 10 · 카드 안 6). AI 점검 카드: 위 작은 파란 글씨 · 굵은 두 줄 · 3D 문서 그림 · 큰 단추
  - 이력서 카드: 왼쪽 문서 그림(쓰는 중 회색 · 완성 파랑) · 대표 파랑 딱지 · 남은 % 딱지(막대는 뺐다) · 제목 · 희망 직무 · 고친 날 · ⋯
    아래 미리보기 · 이어서 쓰기(완성이면 고치기)
  - ⋯ 메뉴: 대표로 지정(이미 대표면 눌리지 않는 자리로 남겨 메뉴 모양이 같다) · 삭제
    확정안의 삭제는 바로 지우지만, 되돌릴 수 없어 한 번 더 묻는다(경험 지우기와 같은 모양)
  대표 바꾸기 · 삭제는 웹과 같은 액션(서버가 /resume 을 다시 그린다). 누르는 즉시 화면이 먼저 바뀌고(useOptimistic) 실패하면 되돌아온다.
*/

type Change = { type: "main"; id: string } | { type: "delete"; id: string };

export function AppResumeScreen({
  resumes,
  resumeAtLimit,
  resumeLimitText,
  agents,
  letters,
  letterAtLimit,
  letterLimitText,
  experiences,
}: {
  resumes: AppResumeItem[];
  resumeAtLimit: boolean;
  resumeLimitText: string;
  agents: AppAgent[];
  letters: AppCoverLetterRow[];
  letterAtLimit: boolean;
  letterLimitText: string;
  experiences: ExperienceBankItem[];
}) {
  const router = useRouter();
  const [shown, change] = useOptimistic(resumes, (list: AppResumeItem[], c: Change) =>
    c.type === "delete" ? list.filter((r) => r.id !== c.id) : list.map((r) => ({ ...r, isPrimary: r.id === c.id })),
  );
  const [, startChange] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const list = mainFirst(shown);

  const [pick, setPick] = useState(false);
  const [pickResume, setPickResume] = useState(false);
  const [checkId, setCheckId] = useState<string | null>(null); // 점검할 이력서(없으면 대표 = 맨 앞)
  const checking = list.find((r) => r.id === checkId) ?? list[0];
  const [result, setResult] = useState<ReviewOpen | null>(null);
  // AI 점검이 도는 동안의 오리 화면(동의 창이 끝난 뒤에만). done = 결과가 와서 100% 를 잠깐 보이는 중
  const [waiting, setWaiting] = useState<{ agentName: string; done: boolean } | null>(null);
  const [preview, setPreview] = useState<AppResumeItem | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // 앱 인쇄창(새 앱 빌드)으로 찍을 인쇄 전용 사본
  const [printCopy, setPrintCopy] = useState<ResumeDetail | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const menuFor = list.find((r) => r.id === menu);

  const run = (c: Change, action: () => Promise<void>, fail: string) => {
    setNotice(null);
    startChange(async () => {
      change(c);
      try {
        await action();
        router.refresh();
      } catch {
        setNotice(fail);
      }
    });
  };

  // AI 점검을 처음 누르면 외부 AI 전송 동의 시트(점검 창 위에 뜬다)
  const consent = useAiConsent("app");
  /** 점검. 동의 창에서 취소하면 false — 점검 창은 그대로 둔다 */
  const startReview = async (resumeId: string, agentId: string | undefined): Promise<boolean> => {
    const r = list.find((x) => x.id === resumeId);
    const picked = agents.find((a) => a.id === (agentId ?? r?.templateId));
    try {
      if (agentId && agentId !== r?.templateId) await changeResumeTemplateAction(resumeId, agentId);
      // 서버는 동의가 없으면 점검 없이 곧바로 "동의 필요"를 돌려준다 — 그때는 오리 화면을 내려 동의 창이 가리지 않게 하고, 동의 뒤 다시 부를 때 다시 띄운다
      const review = await consent.withAiConsent(async () => {
        setWaiting({ agentName: picked ? agentShort(picked).name : "고른", done: false });
        const res = await reviewResumeAiAction(resumeId);
        if (isAiConsentRequired(res)) setWaiting(null);
        return res;
      });
      if (!review) {
        if (agentId && agentId !== r?.templateId) router.refresh(); // 기준은 이미 바꿨다
        return false;
      }
      const detail = await getMyResumeDetailAction(resumeId).catch(() => null);
      const agent = agents.find((a) => a.id === (agentId ?? detail?.resume.templateId));
      // 100% · "다 봤어요!"를 잠깐 보이고 결과로(직업진단 · 지원금 찾기와 같다)
      setWaiting((w) => (w ? { ...w, done: true } : w));
      await new Promise((ok) => setTimeout(ok, REVIEW_HOLD_MS));
      setResult({ resumeId, title: r?.title ?? "", agentName: agent ? agentShort(agent).name : "AI", review, detail });
      if (agentId && agentId !== r?.templateId) router.refresh(); // 바뀐 기준을 목록에도
      return true;
    } finally {
      setWaiting(null);
    }
  };

  return (
    <>
    {/* ah-tight: 큰 글씨일 때 카드 안 · 사이 · 양옆 여백을 줄인다(globals.css, 확정안 탭 화면 zz-tight 와 같은 규칙) */}
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field print:hidden">
      {/* 머리: 위로 밀어도 남는다. 앱 위쪽 줄이 비워 둔 상태바 자리를 같은 회색으로 덮는다(앱 마이와 같은 방식) */}
      <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center pr-2 pl-5">
          <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">이력서</h1>
        </div>
      </header>

      <div className="space-y-10 px-5 pt-2 pb-10 [html[data-ah-big]_&]:space-y-8">
        {/* 고워크 홈 카드처럼: 위 작은 파란 글씨(무엇) · 아래 굵은 두 줄(할 일) · 오른쪽 3D 그림 · 아래 큰 단추 */}
        <section className="rounded-card bg-white p-6">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block text-body-3 font-semibold text-baro-blue-600">지원하기 전에 한 번</span>
              <span className="mt-1 block text-title-3 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
                AI가 이력서를
                <br />
                점검해 드려요
              </span>
              <span className="mt-1.5 block text-body-2 break-keep text-slate-600">고칠 곳과 고친 문장까지 알려 드려요</span>
            </span>
            {/* 큰 글씨: 그림을 줄여 두 줄 제목 칸을 넓힌다(확정안 출석 · 사장님 카드처럼) */}
            <AppArt name="resume" priority className="size-20 shrink-0 [html[data-ah-big]_&]:size-16" />
          </div>
          {list.length > 0 ? (
            <button type="button" onClick={() => setPick(true)} disabled={agents.length === 0} className="mt-6 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
              AI 이력서 점검 받기
            </button>
          ) : (
            // 점검할 이력서가 없으면 만들기부터(확정안은 이력서가 늘 있는 예시)
            <Link href="/resume/new" className={cn("mt-6 flex h-14 w-full items-center justify-center rounded-xl text-body-1 font-semibold", resumeAtLimit ? "pointer-events-none bg-slate-200 text-slate-500" : "bg-baro-blue text-white")}>
              이력서 먼저 만들기
            </Link>
          )}
        </section>

        <section>
          <h3 className={cn("px-1 text-title-3 font-bold tracking-[-0.01em] text-slate-900", list.length > 1 ? "pb-1" : "pb-4")}>
            내 이력서 <span className="font-medium text-slate-600">{list.length}</span>
          </h3>
          {/* 대표가 무엇인지는 딱지만 봐서는 모른다. 고를 수 있을 때(2개 이상)만 한 줄로(웹과 같은 말) */}
          {list.length > 1 && <p className="px-1 pb-4 text-body-2 break-keep text-slate-600">대표 이력서가 맨 앞에 와요. 진단과 상담에서는 이 이력서를 봐요.</p>}
          {notice && (
            <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-body-2 font-medium text-baro-danger">
              {notice}
            </p>
          )}
          {info && (
            <p role="status" className="mb-4 rounded-xl bg-slate-100 px-4 py-3 text-body-2 font-medium break-keep text-slate-700">
              {info}
            </p>
          )}
          <ul className="space-y-4">
            {list.map((r) => {
              const chip = resumeDoneText(r.completeness);
              return (
                <li key={r.id} className="rounded-card bg-white p-6">
                  {/* 왼쪽 그림 · 상태 딱지(쓰는 중 회색, 완성 파랑) · 대표 파랑. 막대는 뺐다(남은 % 는 딱지에) */}
                  <div className="flex items-start gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-body-3 font-semibold">
                        {r.isPrimary && <span className="rounded-full bg-baro-blue px-2 py-0.5 text-white [html[data-ah-big]_&]:whitespace-nowrap">대표</span>}
                        <span className={cn("rounded-full px-2 py-0.5 [html[data-ah-big]_&]:text-caption-1 [html[data-ah-big]_&]:whitespace-nowrap", chip.done ? "bg-blue-50 text-baro-blue" : "bg-slate-100 text-slate-700")}>{chip.text}</span>
                      </span>
                      <span className={cn("mt-1.5 block text-body-1 font-semibold break-keep", r.title ? "text-slate-900" : "text-slate-600")}>{r.title || "제목 없는 이력서"}</span>
                      {/* 큰 글씨: "요양보호사 · / 2026.12.09 고침"처럼 점이 매달리지 않게 희망 직무 · 고친 날을 한 줄씩(점은 뺀다, 확정안 일자리 카드 회사 · 거리와 같은 방식) */}
                      <span className="mt-0.5 block text-body-2 text-slate-600">
                        {r.desiredJobTitle && (
                          <span className="[html[data-ah-big]_&]:block">
                            {r.desiredJobTitle}
                            <span className="[html[data-ah-big]_&]:hidden"> · </span>
                          </span>
                        )}
                        {kstDotDate(r.updatedAt)} 고침
                      </span>
                    </span>
                    <button type="button" onClick={() => setMenu(r.id)} aria-label={`${r.title || "제목 없는 이력서"} 메뉴`} className="-mt-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-500">
                      <Ellipsis className="size-5" aria-hidden />
                    </button>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPreview(r)} className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-body-1 font-medium text-slate-800">
                      <Eye className="size-5" aria-hidden />
                      미리보기
                    </button>
                    <Link
                      href={`/resume/${r.id}/edit`}
                      className={cn("flex h-12 items-center justify-center rounded-xl text-body-1 font-semibold", chip.done ? "border border-slate-300 text-slate-900" : "bg-baro-blue text-white")}
                    >
                      {chip.done ? "고치기" : "이어서 쓰기"}
                    </Link>
                  </div>
                </li>
              );
            })}
            <li>
              <NewRow art="resume" href="/resume/new" top="내 정보를 불러와 빠르게" title="새 이력서 만들기" locked={resumeAtLimit} lockedText={resumeLimitText} />
            </li>
          </ul>
        </section>

        <CoverLetterSection letters={letters} atLimit={letterAtLimit} limitText={letterLimitText} />
        <ExperienceBank initialItems={experiences} />
      </div>

      {pick && checking && (
        <AgentSheet resume={checking} agents={agents} canChange={list.length > 1} onChange={() => setPickResume(true)} onClose={() => setPick(false)} onStart={startReview} />
      )}
      {pickResume && <ResumePickSheet resumes={list} value={checking?.id} onClose={() => setPickResume(false)} onPick={setCheckId} />}
      {result && <ReviewSheet open={result} onClose={() => setResult(null)} />}
      {waiting && <ReviewWaiting agentName={waiting.agentName} done={waiting.done} />}
      {consent.dialog}
      {preview && (
        <AppResumePreviewSheet
          resumeId={preview.id}
          title={preview.title}
          onClose={() => setPreview(null)}
          // 앱 웹뷰는 window.print 를 받지 않는다 — 새 앱 빌드는 앱 인쇄창, 옛 빌드는 휴대폰 브라우저(app-pdf.ts)
          onPrint={(detail) => {
            setNotice(null);
            setInfo(APP_PDF_WORKING);
            void saveAppPdf({ kind: "resume", id: detail.resume.id, name: detail.resume.title || "이력서", showCopy: () => setPrintCopy(detail) }).then((m) => {
              if (m?.bad) setNotice(m.text);
              else setInfo(m?.text ?? null);
            });
          }}
        />
      )}
      {menuFor && (
        <ResumeMenu
          title={menuFor.title || "제목 없는 이력서"}
          isMain={menuFor.isPrimary}
          onClose={() => setMenu(null)}
          onMain={() => run({ type: "main", id: menuFor.id }, () => setPrimaryResumeAction(menuFor.id), "대표 이력서를 바꾸지 못했어요. 잠시 뒤 다시 해 주세요.")}
          onDelete={() => {
            // 메뉴를 먼저 닫는다(지운 이력서가 목록에서 빠지며 메뉴가 닫힘 처리 없이 사라졌다가, 실패해 되돌아올 때 다시 뜨지 않게)
            setMenu(null);
            run({ type: "delete", id: menuFor.id }, () => deleteResumeAction(menuFor.id), "이력서를 지우지 못했어요. 잠시 뒤 다시 해 주세요.");
          }}
        />
      )}
    </div>
      {/* 인쇄 전용 사본은 화면 상자 밖에 — 상자를 print:hidden 으로 빼야 긴 화면 길이만큼 빈 장이 붙지 않는다(자소서 고치기와 같은 구조, 12/9 리뷰) */}
      <AppResumePrintCopy detail={printCopy} />
    </>
  );
}

/** 이력서 ⋯ 메뉴(웹 document-menu). 이미 대표면 눌리지 않는 자리로 남긴다. 삭제는 한 번 더 묻는다 */
function ResumeMenu({ title, isMain, onClose, onMain, onDelete }: { title: string; isMain: boolean; onClose: () => void; onMain: () => void; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <AppSheet label={`${title} 메뉴`} onClose={onClose} className="px-5 pt-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <p className="px-1 text-body-1 font-semibold break-keep text-slate-900">{title}</p>
          {asking ? (
            <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3">
              <p className="text-body-2 font-semibold break-keep text-slate-900">이 이력서를 지울까요? 지우면 되돌릴 수 없어요.</p>
              {isMain && <p className="mt-0.5 text-body-3 break-keep text-slate-600">남은 이력서 중 가장 최근에 고친 것이 대표가 돼요.</p>}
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
                <button
                  type="button"
                  disabled={isMain}
                  onClick={() => {
                    onMain();
                    close();
                  }}
                  className="flex min-h-15 w-full items-center gap-3 px-1 text-left text-body-1 font-medium text-slate-900 disabled:text-slate-500"
                >
                  <Star className={cn("size-5 shrink-0", isMain ? "fill-slate-400 text-slate-400" : "text-slate-700")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block">{isMain ? "대표 이력서예요" : "대표로 지정"}</span>
                    {!isMain && <span className="block text-body-3 font-normal break-keep text-slate-600">맨 앞에 오고, 진단과 상담에서 이 이력서를 봐요</span>}
                  </span>
                </button>
              </li>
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
