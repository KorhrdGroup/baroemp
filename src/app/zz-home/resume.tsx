"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Briefcase, Check, ChevronDown, ClipboardList, Compass, Download, Ellipsis, Eye, FileCheck2, FileText, HandHeart, Sparkles, PenLine, Plus, Star, ThumbsUp, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CoverLetterSection, ExperienceBank, NewRow } from "./cover-letter";
import { BackButton } from "./detail";
import { Art } from "./duck";
import { SheetFrame } from "./motion";
import { TabBar } from "./parts";
import { read, subscribe, write } from "./toast";

/*
  확정안 이력서 탭(12/7). 웹사이트 이력서(/resume · features/resume)를 앱 모양으로 옮겼다. 회원만(로그인 전엔 탭이 로그인 시트).
  - 목록: AI 점검 카드(다음 할 일 5단계 "이력서 첨삭 받기"가 오는 곳) · 내 이력서(대표 · 완성도) · 새 이력서 · 자기소개서 · 경험뱅크(cover-letter.tsx)
  - AI 점검: 기준 고르기(웹사이트 resume-agents 넷) → 점검 결과(review-rail: 점수 · 점수 영향 순 고칠 곳 · AI 고친 문장 · 적용하기)
  - 미리보기 · 고치기(웹사이트 편집 화면의 항목 카드). 시안이라 저장은 하지 않는다. 이름 · 연락처 · 경력은 모두 예시
*/
export const RESUMES = [
  { id: "r1", title: "요양보호사 지원용 이력서", job: "요양보호사", edited: "12.05", status: "작성중", main: true, done: 83 },
  { id: "r2", title: "사무보조 이력서", job: "사무 · 경리", edited: "11.20", status: "완성", main: false, done: 100 },
];

export function ResumeHome() {
  const [pick, setPick] = useState(false);
  const [result, setResult] = useState<{ agent: string; id: string; title: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // 대표 이력서(웹사이트 "대표로 지정"과 같다, 12/9). 대표는 하나뿐이고 맨 앞에 온다. 시안이라 이 화면 안에서만 바뀐다
  const [mainId, setMainId] = useState("r1");
  const [gone, setGone] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [checkId, setCheckId] = useState<string | null>(null); // 점검할 이력서(없으면 대표)
  const [pickResume, setPickResume] = useState(false);
  const resumes = RESUMES.filter((r) => !gone.includes(r.id))
    .map((r) => ({ ...r, main: r.id === mainId }))
    .sort((a, b) => Number(b.main) - Number(a.main));
  const menuFor = resumes.find((r) => r.id === menu);
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center pr-2 pl-5">
          <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">이력서</h1>
        </div>
      </header>

      <div className="space-y-10 px-5 pt-2 pb-10 [html[data-zz-big]_&]:space-y-8">
        {/* 고워크 홈 카드처럼(12/7): 위 작은 파란 글씨(무엇) · 아래 굵은 두 줄(할 일) · 오른쪽 3D 그림 · 아래 큰 단추 */}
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
            <Art name="resume" priority className="size-20 shrink-0" />
          </div>
          <button type="button" onClick={() => setPick(true)} className="mt-6 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            AI 이력서 점검 받기
          </button>
        </section>

        <section>
          <h3 className={cn("px-1 text-title-3 font-bold tracking-[-0.01em] text-slate-900", resumes.length > 1 ? "pb-1" : "pb-4")}>
            내 이력서 <span className="font-medium text-slate-600">{resumes.length}</span>
          </h3>
          {/* 대표가 무엇인지는 딱지만 봐서는 모른다. 고를 수 있을 때(2개 이상)만 한 줄로(웹사이트와 같은 말) */}
          {resumes.length > 1 && <p className="px-1 pb-4 text-body-2 break-keep text-slate-600">대표 이력서가 맨 앞에 와요. 진단과 상담에서는 이 이력서를 봐요.</p>}
          <ul className="space-y-4">
            {resumes.map((r) => (
              <li key={r.id} className="rounded-card bg-white p-6">
                {/* 12/9: 왼쪽 그림 · 상태 딱지(쓰는 중 회색, 완성 파랑) · 대표 파랑. 막대는 뺐다(남은 % 는 딱지에) */}
                <div className="flex items-start gap-3">
                  <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl", r.done < 100 ? "bg-slate-100 text-slate-700" : "bg-blue-50 text-baro-blue")}>
                    {r.done < 100 ? <FileText className="size-6" strokeWidth={2.2} aria-hidden /> : <FileCheck2 className="size-6" strokeWidth={2.2} aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5 text-body-3 font-semibold">
                      {r.main && <span className="rounded-full bg-baro-blue px-2 py-0.5 whitespace-nowrap text-white">대표</span>}
                      <span className={cn("rounded-full px-2 py-0.5 whitespace-nowrap", r.done < 100 ? "bg-slate-100 text-slate-700" : "bg-blue-50 text-baro-blue")}>{r.done < 100 ? `${100 - r.done}%만 더 채우면 완성` : "완성했어요"}</span>
                    </span>
                    <span className="mt-1.5 block text-body-1 font-semibold text-slate-900">{r.title}</span>
                    <span className="mt-0.5 block text-body-2 text-slate-600">
                      {r.job} · {r.edited} 고침
                    </span>
                  </span>
                  <button type="button" onClick={() => setMenu(r.id)} aria-label={`${r.title} 메뉴`} className="-mt-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-500">
                    <Ellipsis className="size-5" aria-hidden />
                  </button>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setPreview(r.id)} className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-body-1 font-medium text-slate-800">
                    <Eye className="size-5" aria-hidden />
                    미리보기
                  </button>
                  <Link href={`/zz-home/final/resume/edit?r=${r.id}`} className={cn("flex h-12 items-center justify-center rounded-xl text-body-1 font-semibold", r.done < 100 ? "bg-baro-blue text-white" : "border border-slate-300 text-slate-900")}>
                    {r.done < 100 ? "이어서 쓰기" : "고치기"}
                  </Link>
                </div>
              </li>
            ))}
            <li>
              <NewRow href="/zz-home/final/resume/edit?r=new" top="내 정보를 불러와 빠르게" title="새 이력서 만들기" />
            </li>
          </ul>
        </section>

        <CoverLetterSection />
        <ExperienceBank />
      </div>

      <TabBar v="final" isNew={false} current="이력서" />
      {pick && (
        <AgentSheet
          resume={resumes.find((r) => r.id === checkId) ?? resumes[0]}
          canChange={resumes.length > 1}
          onChange={() => setPickResume(true)}
          onClose={() => setPick(false)}
          onPick={(agent, id) => setResult({ agent, id, title: resumes.find((r) => r.id === id)?.title ?? "" })}
        />
      )}
      {pickResume && <ResumePickSheet resumes={resumes} value={(resumes.find((r) => r.id === checkId) ?? resumes[0])?.id} onClose={() => setPickResume(false)} onPick={setCheckId} />}
      {result && <ReviewSheet agent={result.agent} resumeId={result.id} resume={result.title} onClose={() => setResult(null)} />}
      {preview && <PreviewSheet resumeId={preview} title={RESUMES.find((r) => r.id === preview)?.title ?? ""} onClose={() => setPreview(null)} />}
      {menuFor && (
        <ResumeMenu
          title={menuFor.title}
          isMain={menuFor.main}
          onClose={() => setMenu(null)}
          onMain={() => setMainId(menuFor.id)}
          onDelete={() => {
            const left = resumes.filter((r) => r.id !== menuFor.id);
            setGone([...gone, menuFor.id]);
            if (menuFor.main && left[0]) setMainId(left[0].id);
          }}
        />
      )}
    </div>
  );
}

/** 이력서 ⋯ 메뉴(웹사이트 document-menu). 이미 대표면 눌리지 않는 자리로 남겨 메뉴 모양이 늘 같다 */
function ResumeMenu({ title, isMain, onClose, onMain, onDelete }: { title: string; isMain: boolean; onClose: () => void; onMain: () => void; onDelete: () => void }) {
  return (
    <SheetFrame label={`${title} 메뉴`} onClose={onClose} className="px-5 pt-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <p className="px-1 text-body-1 font-semibold text-slate-900">{title}</p>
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
                  {!isMain && <span className="block text-body-3 font-normal text-slate-600">맨 앞에 오고, 진단과 상담에서 이 이력서를 봐요</span>}
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  onDelete();
                  close();
                }}
                className="flex min-h-15 w-full items-center gap-3 px-1 text-left text-body-1 font-medium text-red-600"
              >
                <Trash2 className="size-5 shrink-0" aria-hidden />
                삭제
              </button>
            </li>
          </ul>
          <button type="button" onClick={close} className="mt-3 h-14 w-full rounded-xl bg-slate-100 text-body-1 font-medium text-slate-800">
            닫기
          </button>
        </>
      )}
    </SheetFrame>
  );
}

/** 점검할 이력서 고르기 시트(점검 창 위에 하나 더). 고르면 바로 닫힌다 */
function ResumePickSheet({ resumes, value, onClose, onPick }: { resumes: ResumeItem[]; value?: string; onClose: () => void; onPick: (id: string) => void }) {
  return (
    <SheetFrame label="점검할 이력서 고르기" onClose={onClose} className="max-h-[80dvh] overflow-y-auto px-5 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-bold text-slate-900">점검할 이력서</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {resumes.map((r) => {
              const on = r.id === value;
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
                        {r.main && <span className="shrink-0 rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold text-white">대표</span>}
                        <span className={cn("truncate text-body-1 text-slate-900", on ? "font-semibold" : "font-medium")}>{r.title}</span>
                      </span>
                      <span className="mt-0.5 block text-body-3 text-slate-600">
                        {r.done < 100 ? `${r.done}% 채움` : "완성"} · {r.edited} 고침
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
    </SheetFrame>
  );
}

/** 점검 기준(웹사이트 resume-agents 넷). 이모지 대신 앱의 회색 동그라미 그림. 예시 회원은 중장년 재취업을 먼저 골라 둔다. */
const AGENTS = [
  { id: "standard", icon: ClipboardList, name: "표준 취업", why: "어느 직무에나 맞는 기본 점검" },
  { id: "career", icon: Briefcase, name: "경력직", why: "쌓아 온 경력이 잘 드러나는지" },
  { id: "senior", icon: Compass, name: "중장년 재취업", why: "오래 쉰 기간 · 새 직무 도전을 어떻게 쓸지" },
  { id: "care", icon: HandHeart, name: "복지 · 돌봄", why: "요양 · 복지 현장에서 보는 것 중심" },
];

type ResumeItem = (typeof RESUMES)[number];

/** 점검 창(12/9): 이력서가 둘 이상이면 맨 위에서 점검할 이력서를 고른다(대표가 먼저 골라져 있다). 그 아래 기준 */
function AgentSheet({ resume: cur, canChange, onChange, onClose, onPick }: { resume?: ResumeItem; canChange: boolean; onChange: () => void; onClose: () => void; onPick: (agent: string, resumeId: string) => void }) {
  const [id, setId] = useState("senior");
  const agent = AGENTS.find((a) => a.id === id);
  return (
    <SheetFrame label="AI 이력서 점검" onClose={onClose} className="max-h-[92dvh] overflow-y-auto px-5 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-bold text-slate-900">AI 이력서 점검</h2>

          {/* 이력서는 한 줄(12/9). 누르면 이력서 고르는 시트가 하나 더 올라온다(모바일 앱 방식). 대표가 먼저 골라져 있다 */}
          <p className="mt-5 text-body-2 font-semibold text-slate-700">점검할 이력서</p>
          <button type="button" disabled={!canChange} onClick={onChange} className="mt-2 flex h-14 w-full items-center gap-2 rounded-xl border border-slate-300 px-4 text-left">
            {cur?.main && <span className="shrink-0 rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold text-white">대표</span>}
            <span className="min-w-0 flex-1 truncate text-body-1 font-semibold text-slate-900">{cur?.title}</span>
            {canChange && <ChevronDown className="size-5 shrink-0 text-slate-500" aria-hidden />}
          </button>

          {/* 기준은 이름만 두 줄 두 칸, 고른 기준의 설명은 아래 한 줄(12/9) */}
          <p className="mt-6 text-body-2 font-semibold text-slate-700">점검 기준</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {AGENTS.map(({ id: a, icon: Icon, name }) => {
              const on = a === id;
              return (
                <button key={a} type="button" aria-pressed={on} onClick={() => setId(a)} className={cn("flex h-14 items-center gap-2 rounded-xl border px-3.5 text-left", on ? "border-baro-blue bg-blue-50" : "border-slate-300")}>
                  <Icon className={cn("size-5 shrink-0", on ? "text-baro-blue" : "text-slate-600")} aria-hidden />
                  <span className={cn("text-body-1 break-keep", on ? "font-semibold text-baro-blue" : "font-medium text-slate-800")}>{name}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 px-1 text-body-2 break-keep text-slate-600">{agent?.why}</p>

          <div className="mt-6 grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={close} className="h-14 rounded-xl border border-slate-300 px-6 text-body-1 font-medium text-slate-800">
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                onPick(id, cur?.id ?? "r1");
                close();
              }}
              className="h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
            >
              점검 시작
            </button>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/** 점검 결과에서 고칠 곳(웹사이트 review-rail, 점수 영향 순). ai 가 있으면 펼쳐서 AI 가 고친 문장 → 적용하기. */
const FIXES = [
  { id: "career", title: "경력 내용 보완", must: true, gain: 10, now: "요양원에서 어르신 돌봄", ai: "요양원에서 어르신 12분의 식사 · 목욕 · 이동을 돕고, 돌봄 일지를 날마다 썼어요." },
  { id: "intro", title: "한 줄 소개 쓰기", must: true, gain: 8, now: "", ai: "사무 · 고객응대 경력 20년, 요양보호사 1급을 따고 돌봄 일을 시작하는 지원자예요." },
  { id: "license", title: "자격증 취득 연월 채우기", must: false, gain: 4, now: "요양보호사 1급", ai: "" },
];
/** 이력서마다 결과 예시(12/9). 사무보조는 완성본이라 점수가 높고 필수가 없다 */
const REVIEWS: Record<string, { base: number; fixes: typeof FIXES; good: string[] }> = {
  r1: { base: 72, fixes: FIXES, good: ["희망 직무와 근무 지역이 분명해요", "연락처가 빠짐없이 적혀 있어요"] },
  r2: {
    base: 86,
    fixes: [
      { id: "result", title: "경력에 성과 숫자 넣기", must: false, gain: 6, now: "거래처 정산 업무 담당", ai: "매달 거래처 40곳의 정산을 맡아, 마감 날짜를 한 번도 넘기지 않았어요." },
      { id: "tools", title: "쓸 줄 아는 프로그램 적기", must: false, gain: 4, now: "컴퓨터 활용 가능", ai: "엑셀(합계 · 정렬 · 표 만들기), 한글 문서 작성, 더존 회계 프로그램을 써요." },
    ],
    good: ["경력이 빠짐없이 차례대로 적혀 있어요", "희망 직무가 분명해요", "연락처가 빠짐없이 적혀 있어요"],
  },
};

function ReviewSheet({ agent, resumeId, resume, onClose }: { agent: string; resumeId: string; resume: string; onClose: () => void }) {
  const { base, fixes, good } = REVIEWS[resumeId] ?? REVIEWS.r1;
  const [fixed, setFixed] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(fixes[0]?.id ?? null);
  const score = base + fixes.filter((f) => fixed.includes(f.id)).reduce((s, f) => s + f.gain, 0);
  const projected = base + fixes.reduce((s, f) => s + f.gain, 0);
  const name = AGENTS.find((a) => a.id === agent)?.name;
  const left = fixes.filter((f) => !fixed.includes(f.id));
  const mustLeft = left.filter((f) => f.must).length;
  const fix = (id: string) => {
    setFixed((x) => [...x, id]);
    setOpen(fixes.find((f) => f.id !== id && !fixed.includes(f.id))?.id ?? null);
  };
  return (
    <SheetFrame page label="AI 점검 결과" onClose={onClose}>
      {(close) => (
        <>
          <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
            <h2 className="text-body-1 font-semibold text-slate-900">AI 점검 결과</h2>
            <button type="button" aria-label="닫기" onClick={close} className="flex size-12 items-center justify-center text-slate-800">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-5 pb-6">
            {/* 점수(12/9): 지금 점수는 진한 파랑, 다 고치면 오를 만큼은 연한 파랑으로 막대에 같이. 안내는 한 줄 */}
            <p className="text-body-3 text-slate-600">
              {name} 기준 · {resume || "요양보호사 지원용 이력서"}
            </p>
            <p className="mt-2 flex items-baseline gap-1">
              <span className="text-[44px] leading-none font-bold tracking-[-0.03em] text-baro-blue tabular-nums">{score}</span>
              <span className="text-title-3 font-semibold text-slate-600">/ 100점</span>
            </p>
            <div className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100">
              <span className="absolute inset-y-0 left-0 rounded-full bg-blue-200" style={{ width: `${projected}%` }} />
              <span className="absolute inset-y-0 left-0 rounded-full bg-baro-blue transition-[width] duration-500" style={{ width: `${score}%` }} />
            </div>
            <p className="mt-2.5 text-body-2 break-keep text-slate-700">
              {left.length ? (
                <>
                  다 고치면 <b className="font-semibold text-baro-blue">{projected}점</b>까지 올라요
                </>
              ) : (
                "고칠 곳을 모두 고쳤어요"
              )}
            </p>

            {/* 잘한 점을 먼저, 펼쳐서(12/9). 고칠 곳보다 위에 두어 기운을 북돋는다 */}
            <section className="mt-6 rounded-xl bg-emerald-50 px-4 py-3.5">
              <h3 className="flex items-center gap-1.5 text-body-1 font-semibold text-slate-900">
                <ThumbsUp className="size-5 shrink-0 text-emerald-600" aria-hidden />
                잘하신 부분
              </h3>
              <ul className="mt-2 space-y-1.5">
                {good.map((g) => (
                  <li key={g} className="flex items-start gap-2 text-body-2 break-keep text-slate-800">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" strokeWidth={2.8} aria-hidden />
                    {g}
                  </li>
                ))}
              </ul>
            </section>

            <h3 className="mt-7 flex flex-wrap items-baseline justify-between gap-x-2 text-body-1 font-semibold text-slate-900 [html[data-zz-big]_&]:mt-5">
              고칠 곳 {left.length}개
              <span className="text-body-3 font-medium text-slate-600">{mustLeft ? "필수부터 고치면 가장 크게 올라요" : "점수 영향 순"}</span>
            </h3>
            <ul className="mt-3 space-y-2">
              {fixes.map((f) => {
                const done = fixed.includes(f.id);
                const isOpen = open === f.id && !done;
                return (
                  <li key={f.id} className={cn("rounded-xl border", isOpen ? "border-slate-800" : "border-slate-200")}>
                    <button type="button" aria-expanded={isOpen} disabled={done} onClick={() => setOpen(isOpen ? null : f.id)} className="flex min-h-15 w-full items-center gap-2 px-4 text-left">
                      <span className={cn("flex-1 text-body-1", done ? "font-medium text-slate-500" : "font-semibold text-slate-900")}>{f.title}</span>
                      {f.must && !done && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-body-3 font-semibold text-rose-600">필수</span>}
                      <span className={cn("w-12 text-right text-body-2 font-semibold", done ? "text-slate-500" : "text-baro-blue")}>{done ? "완료" : `+${f.gain}`}</span>
                      {!done && <ChevronDown className={cn("size-5 text-slate-500 transition-transform duration-300", isOpen && "rotate-180")} aria-hidden />}
                    </button>
                    <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!isOpen}>
                      <div className="min-h-0 overflow-hidden"><div className="px-4 pb-4">
                        {f.now && (
                          <p className="rounded-lg bg-baro-field px-3 py-2.5 text-body-2 text-slate-600">
                            <span className="block text-body-3 font-medium text-slate-500">지금</span>
                            {f.now}
                          </p>
                        )}
                        {f.ai ? (
                          <p className="mt-2 rounded-lg bg-baro-blue-50 px-3 py-2.5 text-body-2 break-keep text-slate-900">
                            <span className="flex items-center gap-1 text-body-3 font-semibold text-baro-blue">
                              <Sparkles className="size-4" aria-hidden />
                              AI가 이렇게 고쳐 드릴게요
                            </span>
                            {f.ai}
                          </p>
                        ) : (
                          <p className="mt-2 text-body-2 break-keep text-slate-700">고치기 화면에서 취득 연월을 골라 주세요.</p>
                        )}
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => fix(f.id)} className="h-12 rounded-xl border border-slate-300 text-body-2 font-medium text-slate-800">
                            직접 고쳤어요
                          </button>
                          {f.ai ? (
                            <button type="button" onClick={() => fix(f.id)} className="h-12 rounded-xl bg-baro-blue text-body-2 font-semibold text-white">
                              적용하기
                            </button>
                          ) : (
                            <Link href={`/zz-home/final/resume/edit?r=${resumeId}`} className="flex h-12 items-center justify-center rounded-xl border border-slate-800 text-body-2 font-semibold text-slate-900">
                              고치러 가기
                            </Link>
                          )}
                        </div>
                      </div></div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="mx-auto w-full max-w-xl shrink-0 px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button type="button" onClick={close} className="h-14 w-full rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
              다 봤어요
            </button>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/** 이력서 예시 내용(미리보기 · 고치기가 함께 쓴다). 모두 지어낸 값. */
const ME = {
  name: "김영희",
  birth: "1962",
  phone: "010-0000-0000",
  email: "example@baroemp.kr",
  job: "요양보호사",
  area: "경기 수원시 영통구",
  intro: "",
  career: [
    { company: "○○요양원", role: "요양보호사", period: "2024.04 ~ 지금", work: "요양원에서 어르신 돌봄" },
    { company: "△△상사", role: "사무 · 고객응대", period: "2002.03 ~ 2022.02 (20년)", work: "고객 민원 응대, 거래처 정산, 서류 정리" },
  ],
  license: [{ name: "요양보호사 1급", org: "보건복지부", when: "" }],
  skills: ["상담", "엑셀", "운전"],
};

/** 미리보기 내용은 이력서마다(12/9). 이름 · 연락처는 같고 희망 직무 · 소개 · 경력 순서 · 자격 · 스킬이 다르다 */
const PREVIEW: Record<string, Pick<typeof ME, "job" | "intro" | "career" | "license" | "skills">> = {
  r1: ME,
  r2: {
    job: "사무 · 경리",
    intro: "사무 · 고객응대 20년, 거래처 정산과 서류 정리를 꼼꼼히 해 온 지원자예요.",
    career: [ME.career[1], ME.career[0]],
    license: [
      { name: "컴퓨터활용능력 2급", org: "대한상공회의소", when: "" },
      { name: "전산회계 2급", org: "한국세무사회", when: "" },
    ],
    skills: ["엑셀", "한글", "더존 회계", "고객응대"],
  },
};

function PreviewSheet({ resumeId, title, onClose }: { resumeId: string; title: string; onClose: () => void }) {
  const photo = usePhoto();
  const age = new Date().getFullYear() - Number(ME.birth) - 1;
  const r = PREVIEW[resumeId] ?? PREVIEW.r1;
  const [note, setNote] = useState(false);
  const block = (name: string, children: React.ReactNode) => (
    <section className="mt-10 [html[data-zz-big]_&]:mt-7">
      <h3 className="border-b border-slate-300 pb-2 text-body-1 font-bold text-slate-900">{name}</h3>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  );
  // 빈 칸은 회색 글씨 대신 점선 상자 + 채우기(12/9)
  const empty = (what: string) => (
    <Link href={`/zz-home/final/resume/edit?r=${resumeId}`} className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-body-2 text-slate-600">
      {what} 비어 있어요
      <span className="shrink-0 font-semibold text-baro-blue">채우기</span>
    </Link>
  );
  return (
    <SheetFrame page label="이력서 미리보기" onClose={onClose}>
      {(close) => (
        <>
          <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
            <h2 className="min-w-0 truncate text-body-1 font-semibold text-slate-900">{title || "미리보기"}</h2>
            <button type="button" aria-label="닫기" onClick={close} className="flex size-12 shrink-0 items-center justify-center text-slate-800">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto bg-baro-field px-4 pt-4 pb-6">
            {/* 종이 한 장처럼(12/9): 흰 카드 · 그림자 · 사진 칸 · 굵은 구역 제목 */}
            <article className="rounded-lg bg-white px-6 py-8 shadow-[0_2px_12px_rgba(15,23,42,0.08)] [html[data-zz-big]_&]:px-5 [html[data-zz-big]_&]:py-6">
              <p className="text-center text-title-3 font-bold tracking-[0.3em] text-slate-900">이력서</p>
              <div className="mt-7 flex gap-4 [html[data-zz-big]_&]:mt-5">
                {/* 사진은 올렸을 때만(12/9). 없으면 빈 사진 칸 없이 이름부터 */}
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="증명사진" className="h-24 w-[4.5rem] shrink-0 rounded-md object-cover [html[data-zz-big]_&]:h-20 [html[data-zz-big]_&]:w-15" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-title-3 font-bold text-slate-900">{ME.name}</p>
                  <p className="mt-0.5 text-body-3 text-slate-700">
                    {ME.birth}년생 (만 {age}세)
                    <span className="block">
                      희망 <b className="font-semibold text-slate-900">{r.job}</b>
                    </span>
                  </p>
                  {/* 큰 글자(12/9)는 이름표를 위, 값을 아래로 한 칸씩: 번호가 둘로 쪼개지거나 메일이 잘리지 않게 */}
                  <dl className="mt-2 grid grid-cols-[3.5rem_1fr] gap-y-1 text-body-3 [html[data-zz-big]_&]:grid-cols-1 [html[data-zz-big]_&]:gap-y-0">
                    <dt className="text-slate-500 [html[data-zz-big]_&]:mt-1.5">휴대폰</dt>
                    <dd className="whitespace-nowrap text-slate-900">{ME.phone}</dd>
                    <dt className="text-slate-500 [html[data-zz-big]_&]:mt-1.5">이메일</dt>
                    <dd className="truncate text-slate-900 [html[data-zz-big]_&]:break-all [html[data-zz-big]_&]:whitespace-normal">{ME.email}</dd>
                    <dt className="text-slate-500 [html[data-zz-big]_&]:mt-1.5">희망지역</dt>
                    <dd className="break-keep text-slate-900">{ME.area}</dd>
                  </dl>
                </div>
              </div>
              {block("한 줄 소개", r.intro ? <p className="text-body-2 break-keep text-slate-900">{r.intro}</p> : empty("한 줄 소개가"))}
              {block(
                "경력",
                r.career.map((c) => (
                  <div key={c.company}>
                    {/* 자리가 모자라면(큰 글자) 기간이 회사 이름 아래 줄로 */}
                    <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="text-body-1 font-semibold break-keep whitespace-nowrap text-slate-900">{c.company}</span>
                      <span className="shrink-0 text-body-3 text-slate-600">{c.period}</span>
                    </p>
                    <p className="text-body-2 text-slate-700">{c.role}</p>
                    <p className="mt-1 text-body-2 break-keep text-slate-800">{c.work}</p>
                  </div>
                )),
              )}
              {block(
                "보유 자격",
                r.license.map((l) => (
                  <p key={l.name} className="flex flex-wrap justify-between gap-x-2 text-body-2">
                    <span className="font-medium break-keep text-slate-900">{l.name}</span>
                    <span className="text-slate-600">{l.org}</span>
                  </p>
                )),
              )}
              {block(
                "보유 스킬",
                <p className="flex flex-wrap gap-1.5">
                  {r.skills.map((s) => (
                    <span key={s} className="rounded-full bg-slate-100 px-2.5 py-1 text-body-3 font-medium text-slate-800">
                      {s}
                    </span>
                  ))}
                </p>,
              )}
            </article>
          </div>
          {/* 다음 할 일(12/9): 고치기 · PDF 저장. 시안이라 저장은 알림만 */}
          <div className="mx-auto w-full max-w-xl shrink-0 bg-white px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-1px_0_rgba(15,23,42,0.06)]">
            {note && <p className="pb-2 text-center text-body-3 text-slate-600">시안이라 실제로 저장되지는 않아요</p>}
            <div className="grid grid-cols-2 gap-2">
              <Link href={`/zz-home/final/resume/edit?r=${resumeId}`} className="flex h-14 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-body-1 font-semibold text-slate-900">
                <PenLine className="size-5" aria-hidden />
                고치기
              </Link>
              <button type="button" onClick={() => setNote(true)} className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
                <Download className="size-5" aria-hidden />
                PDF로 저장
              </button>
            </div>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/** AI 다듬기 예시 문장(회사별). 없는 회사는 단추를 숨긴다 */
const AI_WORK: Record<string, string> = { "○○요양원": FIXES[0].ai, "△△상사": "고객센터에서 하루 50여 건의 민원을 응대하고, 매달 거래처 40곳의 정산을 마감 날짜에 맞춰 끝냈어요." };
type Career = (typeof ME.career)[number];
type License = (typeof ME.license)[number];

/**
 * 이력서 고치기(12/9). ?r= 로 어떤 이력서인지 받는다(r1 요양보호사 · r2 사무보조 · new 새 이력서는 기본정보만 불러온 상태).
 * 경력 · 자격 · 스킬은 더하고 뺄 수 있다. 구역마다 채움 표시, 위에는 비어 있는 구역으로 바로 가는 단추. 시안이라 저장은 이 화면 안에서만.
 */
export function ResumeEdit({ id = "r1" }: { id?: string }) {
  const isNew = id === "new";
  const src = isNew ? { job: ME.job, intro: "", career: [] as Career[], license: [] as License[], skills: [] as string[] } : (PREVIEW[id] ?? PREVIEW.r1);
  const title = isNew ? "새 이력서" : (RESUMES.find((r) => r.id === id)?.title ?? RESUMES[0].title);
  const [intro, setIntro] = useState(src.intro);
  const [careers, setCareers] = useState<Career[]>(src.career);
  const [licenses, setLicenses] = useState<License[]>(src.license);
  const [skills, setSkills] = useState<string[]>(src.skills);
  const [skillText, setSkillText] = useState("");
  const [saved, setSaved] = useState(true);
  const [preview, setPreview] = useState(false);
  const dirty = () => setSaved(false);

  const careerOk = careers.some((c) => c.company.trim() && c.work.trim());
  const status = {
    basic: true,
    intro: Boolean(intro.trim()),
    career: careerOk,
    license: licenses.some((l) => l.name.trim()),
    skills: skills.length > 0,
  };
  const names: Record<keyof typeof status, string> = { basic: "기본정보", intro: "한 줄 소개", career: "경력", license: "보유 자격", skills: "보유 스킬" };
  // 경력은 무게가 두 배(필수이자 가장 중요). 요양보호사 예시가 83% 로 나온다
  const points = Object.entries(status).reduce((s, [k, ok]) => s + (ok ? (k === "career" ? 2 : 1) : 0), 0);
  const done = Math.round((points / 6) * 100);
  const missing = (Object.keys(status) as (keyof typeof status)[]).filter((k) => !status[k]);
  const go = (k: string) => document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const field = "mt-1.5 h-13 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400";
  const label = "block text-body-2 font-medium text-slate-700";
  const card = (key: keyof typeof status, children: React.ReactNode, must = false) => (
    <section id={`sec-${key}`} className="scroll-mt-32 bg-white px-5 py-7 [html[data-zz-big]_&]:py-6">
      <h2 className="flex items-center gap-1.5 text-title-3 font-semibold text-slate-900">
        {names[key]}
        {must && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-body-3 font-semibold text-rose-600">필수</span>}
        <span className={cn("ml-auto flex items-center gap-1 text-body-3 font-semibold", status[key] ? "text-baro-blue" : "text-slate-500")}>
          {status[key] ? (
            <>
              <Check className="size-4" strokeWidth={2.8} aria-hidden />
              채움
            </>
          ) : (
            "비어 있어요"
          )}
        </span>
      </h2>
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
  const aiButton = (text: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="flex h-11 items-center gap-1 rounded-xl bg-baro-blue-50 px-3.5 text-body-2 font-semibold text-baro-blue">
      <Sparkles className="size-4" aria-hidden />
      {text}
    </button>
  );
  const addButton = (text: string, onClick: () => void) => (
    <button
      type="button"
      onClick={() => {
        onClick();
        dirty();
      }}
      className="flex h-13 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 text-body-1 font-medium text-slate-700"
    >
      <Plus className="size-5" aria-hidden />
      {text}
    </button>
  );
  const removeButton = (what: string, onClick: () => void) => (
    <button
      type="button"
      aria-label={`${what} 빼기`}
      onClick={() => {
        onClick();
        dirty();
      }}
      className="-mr-2 flex size-10 items-center justify-center rounded-full text-slate-500"
    >
      <X className="size-5" aria-hidden />
    </button>
  );
  const setCareer = (i: number, patch: Partial<Career>) => setCareers((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const setLicense = (i: number, patch: Partial<License>) => setLicenses((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const addSkill = () => {
    const s = skillText.trim();
    if (s && !skills.includes(s)) setSkills([...skills, s]);
    setSkillText("");
    dirty();
  };

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight" onChange={dirty}>
      <header className="sticky top-0 z-30 bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <BackButton fallback="/zz-home/final/resume" label="이력서" />
          <span className="text-body-3 text-slate-600">{saved ? "저장됨" : "저장하지 않은 내용이 있어요"}</span>
        </div>
        <div className="border-b border-border px-5 pb-3">
          <div className="flex items-center gap-3">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
              <span className="block h-full rounded-full bg-baro-blue transition-[width] duration-500" style={{ width: `${done}%` }} />
            </span>
            <span className="text-body-2 font-semibold text-slate-800">완성도 {done}%</span>
          </div>
          {/* 무엇이 비었는지 바로(12/9). 누르면 그 구역으로 내려간다 */}
          {missing.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-body-3 text-slate-600">남은 곳</span>
              {missing.map((k) => (
                <button key={k} type="button" onClick={() => go(k)} className="rounded-full bg-slate-100 px-2.5 py-1 text-body-3 font-semibold text-slate-800">
                  {names[k]}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="space-y-2 pb-4">
        <div className="bg-white px-5 pt-6 pb-2">
          <input defaultValue={title} aria-label="이력서 제목" className="w-full text-title-2 font-bold tracking-[-0.02em] text-slate-900 outline-none" />
        </div>
        {card(
          "basic",
          <>
            <PhotoField onChange={dirty} />
            <label className={label}>
              이름
              <input defaultValue={ME.name} className={field} />
            </label>
            <label className={label}>
              전화번호
              <input defaultValue={ME.phone} inputMode="tel" className={field} />
            </label>
            <label className={label}>
              희망직무
              <input defaultValue={src.job} className={field} />
            </label>
            <label className={label}>
              희망근무지역
              <input defaultValue={ME.area} className={field} />
            </label>
          </>,
          true,
        )}
        {card(
          "intro",
          <>
            <textarea
              value={intro}
              onChange={(e) => setIntro(e.target.value)}
              rows={3}
              placeholder="예) 사무 · 고객응대 경력 8년, 사회복지 분야로 직무를 바꾸려는 지원자"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400"
            />
            {careerOk &&
              aiButton("내 경력으로 문장 만들기", () => {
                setIntro(id === "r2" ? (PREVIEW.r2.intro as string) : FIXES[1].ai);
                dirty();
              })}
          </>,
        )}
        {card(
          "career",
          <>
            {careers.map((c, i) => (
              <div key={i} className={cn("space-y-4", i > 0 && "border-t border-slate-100 pt-5")}>
                <p className="flex items-center justify-between text-body-2 font-semibold text-slate-500">
                  경력 {i + 1}
                  {removeButton(`경력 ${i + 1}`, () => setCareers((cs) => cs.filter((_, k) => k !== i)))}
                </p>
                <label className={label}>
                  회사명
                  <input value={c.company} onChange={(e) => setCareer(i, { company: e.target.value })} placeholder="예: ○○요양원" className={field} />
                </label>
                <label className={label}>
                  다닌 기간
                  <input value={c.period} onChange={(e) => setCareer(i, { period: e.target.value })} placeholder="예: 2020.03 ~ 2024.02" className={field} />
                </label>
                <label className={label}>
                  어떤 일을 하셨나요?
                  <textarea value={c.work} onChange={(e) => setCareer(i, { work: e.target.value })} rows={3} placeholder="예: 어르신 식사 · 목욕 · 이동 돕기" className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400" />
                </label>
                {AI_WORK[c.company] &&
                  c.work !== AI_WORK[c.company] &&
                  aiButton("AI 다듬기", () => {
                    setCareer(i, { work: AI_WORK[c.company] });
                    dirty();
                  })}
              </div>
            ))}
            {addButton("경력 더하기", () => setCareers([...careers, { company: "", role: "", period: "", work: "" }]))}
          </>,
          true,
        )}
        {card(
          "license",
          <>
            {licenses.map((l, i) => (
              <div key={i} className={cn("space-y-4", i > 0 && "border-t border-slate-100 pt-5")}>
                <p className="flex items-center justify-between text-body-2 font-semibold text-slate-500">
                  자격 {i + 1}
                  {removeButton(`자격 ${i + 1}`, () => setLicenses((ls) => ls.filter((_, k) => k !== i)))}
                </p>
                <label className={label}>
                  자격명
                  <input value={l.name} onChange={(e) => setLicense(i, { name: e.target.value })} placeholder="예: 요양보호사 1급" className={field} />
                </label>
                <label className={label}>
                  취득 연월
                  <input value={l.when} onChange={(e) => setLicense(i, { when: e.target.value })} placeholder="예: 2025.03" className={field} />
                </label>
              </div>
            ))}
            {addButton("자격 더하기", () => setLicenses([...licenses, { name: "", org: "", when: "" }]))}
          </>,
        )}
        {card(
          "skills",
          <>
            {skills.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {skills.map((s) => (
                  <li key={s} className="flex items-center gap-0.5 rounded-full bg-slate-100 py-1 pr-1 pl-3 text-body-2 font-medium text-slate-800">
                    {s}
                    <button
                      type="button"
                      aria-label={`${s} 빼기`}
                      onClick={() => {
                        setSkills(skills.filter((x) => x !== s));
                        dirty();
                      }}
                      className="flex size-7 items-center justify-center rounded-full text-slate-500"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <input
                value={skillText}
                onChange={(e) => setSkillText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                placeholder="예: 운전, 한글, 요리"
                aria-label="더할 스킬"
                className="h-13 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400"
              />
              <button type="button" onClick={addSkill} disabled={!skillText.trim()} className="h-13 shrink-0 rounded-xl bg-slate-800 px-5 text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
                더하기
              </button>
            </div>
          </>,
        )}
      </div>

      <div aria-hidden className="h-[calc(5.5rem+env(safe-area-inset-bottom))]" />
      {/* 미리보기 · 저장(12/9). 고친 게 없으면 "저장했어요"(눌리지 않음), 고치면 파란 "저장하기" */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-xl grid-cols-[auto_1fr] gap-2 px-5 py-3">
          <button type="button" onClick={() => setPreview(true)} className="flex h-14 items-center gap-1.5 rounded-xl border border-slate-300 px-5 text-body-1 font-medium text-slate-800">
            <Eye className="size-5" aria-hidden />
            미리보기
          </button>
          <button type="button" disabled={saved} onClick={() => setSaved(true)} className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-100 disabled:text-slate-500">
            {saved && <Check className="size-5" aria-hidden />}
            {saved ? "저장했어요" : "저장하기"}
          </button>
        </div>
      </div>
      {preview && <PreviewSheet resumeId={isNew ? "r1" : id} title={title} onClose={() => setPreview(false)} />}
    </div>
  );
}

/**
 * 증명사진(12/9). 사이트 이력서 편집(resume-editor.tsx)과 같게: 사진 칸을 누르면 올리기 · 바꾸기, 아래 "사진 빼기".
 * 시안이라 서버에 올리지 않고 이 창(sessionStorage)에만 작게 줄여 둔다. 미리보기 종이에도 같은 사진이 나온다.
 */
const PHOTO_KEY = "zz-resume-photo";
function usePhoto() {
  return useSyncExternalStore(subscribe, () => read(PHOTO_KEY) ?? "", () => "");
}
function PhotoField({ onChange }: { onChange: () => void }) {
  const photo = usePhoto();
  const input = useRef<HTMLInputElement>(null);
  const pick = (file?: File) => {
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      // 3:4 증명사진 비율로 가운데를 잘라 240x320 으로 줄인다
      const c = document.createElement("canvas");
      c.width = 240;
      c.height = 320;
      const r = Math.max(240 / img.width, 320 / img.height);
      const w = img.width * r;
      const h = img.height * r;
      c.getContext("2d")?.drawImage(img, (240 - w) / 2, (320 - h) / 2, w, h);
      write(PHOTO_KEY, c.toDataURL("image/jpeg", 0.85));
      URL.revokeObjectURL(img.src);
      onChange();
    };
    img.src = URL.createObjectURL(file);
  };
  return (
    <div className="flex items-end gap-4">
      <input ref={input} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <button type="button" onClick={() => input.current?.click()} aria-label={photo ? "사진 바꾸기" : "사진 올리기"} className="relative h-32 w-24 shrink-0 overflow-hidden rounded-xl ring-1 ring-slate-200">
        {photo ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="증명사진" className="size-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-slate-900/60 py-1 text-center text-caption-1 text-white">사진 바꾸기</span>
          </>
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-1.5 bg-slate-50 text-body-3 font-medium text-slate-600">
            <Plus className="size-6" aria-hidden />
            사진 올리기
          </span>
        )}
      </button>
      <div className="min-w-0 pb-1 text-body-3 break-keep text-slate-600">
        <p className="text-body-2 font-medium text-slate-700">증명사진 (선택)</p>
        <p className="mt-0.5">JPG · PNG 5MB 이하</p>
        {photo && (
          <button type="button" onClick={() => { write(PHOTO_KEY, ""); onChange(); }} className="mt-2 h-9 text-body-2 font-medium text-slate-700 underline underline-offset-2">
            사진 빼기
          </button>
        )}
      </div>
    </div>
  );
}
