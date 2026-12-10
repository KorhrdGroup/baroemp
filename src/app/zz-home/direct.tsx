"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BadgeCheck, CalendarDays, Check, ChevronLeft, Clock, Coins, FileText, MapPin, Send, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BossJob } from "./boss";
import { CATEGORIES } from "./categories";
import { BackButton } from "./detail";
import { FinalDuck } from "./duck";
import { Fold } from "./fold";
import { askLogin } from "./guest";
import { SheetFrame } from "./motion";
import { SaveButton } from "./parts";
import { RESUMES } from "./resume";
import { read, subscribe, toggleSave, useSaved, write } from "./toast";

/*
  사장님 직접 공고에 "바로 지원하기"(12/9). 사이트 /jobs/ID/apply 와 같은 흐름을 앱 모양으로:
  공고 상세 → 바로 지원하기 → 보낼 이력서 고르기 · 개인정보 제3자 제공 동의(필수) → 지원 완료.
  고용24 같은 바깥 공고는 지금처럼 "지원하러 가기", 사장님이 우리 앱에 올린 공고만 여기서 바로 지원한다.
  시안: 사장님 모드에서 올린 공고(sessionStorage)를 그대로 보여 주고, 지원하면 사장님 지원자 목록에 "김영희"가 붙는다.
  사장님이 정한 상태(열람 · 연락함 · 합격 · 불합격)가 이 화면 아래 줄에 그대로 보인다(사이트 마이와 같게, 회원은 못 바꿈).
  주소: /zz-home/final/jobs/direct-<사장님 공고 id>, 사장님 공고가 없으면 direct-demo 의 예시 공고.
*/
const JOBS_KEY = "zz-boss-jobs";
const BIZ_KEY = "zz-boss-biz";
const APPL_KEY = "zz-boss-applicants";

const DEMO: BossJob = {
  id: "demo",
  title: "주간보호센터 요양보호사 구해요",
  cat: "care_worker",
  place: "수원시 영통구 매탄동 123",
  type: "시간제",
  payType: "시급",
  pay: 11500,
  days: "월~금",
  hours: "09:00~15:00",
  desc: "어르신 식사 · 산책 · 프로그램을 도와 주세요. 처음이셔도 선배 선생님이 옆에서 알려 드려요.",
  deadline: "",
  contact: "",
  midlife: true,
  careerAny: true,
  open: true,
};

type Applicant = { id: string; jobId: string; name: string; age: number; town: string; career: string; status: "new" | "viewed" | "contacted" | "hired" | "rejected" };
// 사장님이 정한 상태를 구직자 말로
const MY_STATUS: Record<Applicant["status"], { label: string; desc: string; tone: string }> = {
  new: { label: "지원 완료", desc: "사장님이 아직 이력서를 보지 않았어요.", tone: "bg-blue-50 text-baro-blue" },
  viewed: { label: "이력서 열람", desc: "사장님이 이력서를 봤어요. 연락을 기다려 주세요.", tone: "bg-slate-100 text-slate-700" },
  contacted: { label: "연락 받음", desc: "사장님이 연락했어요. 전화나 문자를 확인해 주세요.", tone: "bg-amber-50 text-amber-700" },
  hired: { label: "합격", desc: "축하드려요! 사장님이 합격으로 정했어요.", tone: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "불합격", desc: "이번에는 함께하지 못하게 됐어요. 다른 공고도 찾아볼까요?", tone: "bg-rose-50 text-rose-600" },
};

function useStored<T>(key: string, empty: string): T {
  const raw = useSyncExternalStore(subscribe, () => read(key) ?? empty, () => empty);
  return useMemo(() => JSON.parse(raw) as T, [raw]);
}
const won = (v: number) => v.toLocaleString("ko-KR");
const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? "기타";
const dateLabel = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일까지` : "채용 시 마감";
};

/** 사업자 인증 표시(12/9): 사장님 모드에서 사업자등록번호를 확인한 업체만 공고를 올릴 수 있다 */
function Verified() {
  return (
    <span className="inline-flex items-center gap-0.5 font-semibold text-baro-blue">
      <BadgeCheck className="size-4" aria-hidden />
      인증
    </span>
  );
}

export function DirectJob({ v, id }: { v: string; id: string }) {
  const jobs = useStored<BossJob[]>(JOBS_KEY, "[]");
  const biz = useStored<{ name: string } | null>(BIZ_KEY, "null");
  const applicants = useStored<Applicant[]>(APPL_KEY, "[]");
  const job = jobs.find((j) => j.id === id) ?? DEMO;
  const company = biz?.name ?? "행복돌봄센터";
  const mine = applicants.find((a) => a.id === `${job.id}-me`);
  const saved = useSaved(`direct-${job.id}`);
  const [applying, setApplying] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const facts = [
    { icon: Coins, label: "급여", value: `${job.payType} ${won(job.pay)}원` },
    { icon: CalendarDays, label: "근무 요일", value: job.days },
    { icon: Clock, label: "근무 시간", value: job.hours },
    { icon: MapPin, label: "일하는 곳", value: job.place },
  ].filter((f) => f.value);
  const card = "rounded-card bg-white p-6";

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      <header className="sticky top-0 z-30 flex h-14 items-center bg-baro-field pr-5 pl-2">
        <BackButton fallback={`/zz-home/${v}/jobs`} />
      </header>
      <div className="space-y-4 px-5 pt-2 pb-8">
        <section className={card}>
          <p className="flex flex-wrap items-center gap-x-1 text-body-2 text-slate-600">
            {company}
            <Verified />
            <span>· <span className="font-medium text-slate-800">{job.place.split(" ").slice(1, 2).join(" ") || "수원시"}</span></span>
          </p>
          <h1 className="mt-1.5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{job.title}</h1>
          <p className="mt-3 flex flex-wrap gap-1.5">
            <span className="flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-body-3 font-semibold text-baro-blue">
              <Send className="size-3.5" aria-hidden />
              바로 지원
            </span>
            {[catLabel(job.cat), job.type, job.midlife ? "중장년 우대" : "", job.careerAny ? "경력 무관" : "", dateLabel(job.deadline)].filter(Boolean).map((t) => (
              <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
                {t}
              </span>
            ))}
          </p>
        </section>

        {/* 바로 지원 공고라는 걸 먼저 알린다: 사장님이 우리 앱에 직접 올려, 이력서가 사장님께 바로 간다 */}

        <section className={card}>
          <h2 className="text-title-3 font-semibold text-slate-900">근무 조건</h2>
          <ul className="mt-4 space-y-4">
            {facts.map(({ icon: Icon, label, value }) => (
              <li key={label} className="flex gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field">
                  <Icon className="size-5 text-slate-600" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-body-3 text-slate-600">{label}</span>
                  <span className="block text-body-1 font-medium break-keep text-slate-900">{value}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        {job.desc && (
          <section className={card}>
            <h2 className="text-title-3 font-semibold text-slate-900">하는 일</h2>
            <p className="mt-3 text-body-1 leading-[1.6] break-keep whitespace-pre-line text-slate-800">{job.desc}</p>
          </section>
        )}
      </div>

      {/* 아래 줄: 지원 전이면 바로 지원하기, 지원 뒤면 사장님이 정한 상태와 지원 취소 */}
      <div aria-hidden className="h-[calc(7rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-xl px-5 py-3">
          {mine ? (
            canceling ? (
              <div>
                <p className="text-body-1 font-semibold text-slate-900">지원을 취소할까요?</p>
                <p className="mt-0.5 text-body-2 break-keep text-slate-600">사장님 화면에서 이력서가 바로 사라져요.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setCanceling(false)} className="h-13 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
                    그만두기
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      write(APPL_KEY, JSON.stringify(applicants.filter((a) => a.id !== mine.id)));
                      setCanceling(false);
                    }}
                    className="h-13 rounded-xl bg-slate-800 text-body-1 font-semibold text-white"
                  >
                    지원 취소
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-body-3 font-semibold", MY_STATUS[mine.status].tone)}>{MY_STATUS[mine.status].label}</span>
                  <p className="mt-1 text-body-2 break-keep text-slate-700">{MY_STATUS[mine.status].desc}</p>
                </div>
                {(mine.status === "new" || mine.status === "viewed") && (
                  <button type="button" onClick={() => setCanceling(true)} className="h-12 shrink-0 rounded-xl border border-slate-300 px-4 text-body-2 font-semibold text-slate-700">
                    지원 취소
                  </button>
                )}
              </div>
            )
          ) : (
            // 다른 공고 상세(확정안)와 같은 찜하기(별) + 지원 단추 줄(12/9)
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={saved}
                onClick={() => toggleSave(`direct-${job.id}`)}
                className={cn("flex h-14 shrink-0 items-center gap-1.5 rounded-xl border px-4 text-body-1 font-medium text-slate-800", saved ? "border-slate-800" : "border-slate-300")}
              >
                <Star className={cn("size-5", saved && "zz-pop fill-baro-blue text-baro-blue")} aria-hidden />
                {saved ? "찜 완료" : "찜하기"}
              </button>
              <button
                type="button"
                onClick={() => !askLogin("apply") && setApplying(true)}
                className="flex h-14 flex-1 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
              >
                <Send className="size-5" aria-hidden />
                바로 지원하기
              </button>
            </div>
          )}
        </div>
      </div>

      {applying && (
        <ApplySheet
          job={job}
          company={company}
          onClose={() => setApplying(false)}
          onApply={() =>
            write(
              APPL_KEY,
              JSON.stringify([{ id: `${job.id}-me`, jobId: job.id, name: "김영희", age: 62, town: "영통구", career: "요양보호사 자격 · 사무 10년", status: "new" }, ...applicants.filter((a) => a.id !== `${job.id}-me`)]),
            )
          }
        />
      )}
    </div>
  );
}

/** 사이트 ApplyForm 과 같은 칸: 보낼 이력서(대표가 먼저 골라져 있다) · 개인정보 제3자 제공 동의(필수) · 이 이력서로 지원하기 */
function ApplySheet({ job, company, onClose, onApply }: { job: BossJob; company: string; onClose: () => void; onApply: () => void }) {
  const [pick, setPick] = useState(RESUMES[0].id);
  const [agree, setAgree] = useState(false);
  const [sent, setSent] = useState(false);
  const consent = [
    ["받는 곳", `${company}(이 공고를 올린 사업자)`],
    ["보내는 항목", "이름, 연락처, 이메일, 생년월일, 사는 지역 (시 · 군 · 구까지), 고른 이력서 내용"],
    ["목적", "채용 검토와 연락"],
    ["보관", "공고 마감일로부터 6개월. 지원을 취소하면 사장님 화면에서 바로 사라져요."],
  ];
  return (
    <SheetFrame page label="바로 지원하기" onClose={onClose}>
      {(close) =>
        sent ? (
          <>
            <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 pt-[env(safe-area-inset-top)] text-center">
              <FinalDuck stage={4} priority className="zz-grow size-36" />
              <h2 className="mt-4 text-title-1 font-bold tracking-[-0.02em] text-slate-900">지원했어요!</h2>
              <p className="mt-2 text-body-1 break-keep text-slate-600">
                {company} 사장님께 이력서를 보냈어요.
                <br />
                사장님이 연락하거나 결과를 정하면 알림으로 알려 드려요.
              </p>
              <p className="mt-5 rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-700">
                지원 결과는 <b className="font-semibold text-slate-900">마이 › 지원한 공고</b>에서도 볼 수 있어요.
              </p>
            </div>
            <div className="mx-auto w-full max-w-xl px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button type="button" onClick={close} className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
                확인
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center pt-[env(safe-area-inset-top)] pl-2">
              <button type="button" aria-label="뒤로" onClick={close} className="flex size-12 items-center justify-center text-slate-800">
                <ChevronLeft className="size-6" aria-hidden />
              </button>
              <h2 className="text-body-1 font-semibold text-slate-900">바로 지원하기</h2>
            </div>
            <div className="mx-auto w-full max-w-xl flex-1 space-y-4 overflow-y-auto bg-baro-field px-5 pt-4 pb-6">
              <p className="px-1 text-body-2 break-keep text-slate-600">
                <b className="font-semibold text-slate-900">{company}</b> · {job.title}
              </p>
              <fieldset className="rounded-card bg-white p-5">
                <legend className="float-left mb-3 text-title-3 font-semibold text-slate-900">보낼 이력서</legend>
                <div className="clear-both space-y-2">
                  {RESUMES.map((r) => {
                    const on = pick === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setPick(r.id)}
                        className={cn("flex w-full items-center gap-3 rounded-xl border p-4 text-left", on ? "border-baro-blue bg-blue-50" : "border-slate-200")}
                      >
                        <FileText className={cn("size-6 shrink-0", on ? "text-baro-blue" : "text-slate-500")} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-body-1 font-semibold break-keep text-slate-900">{r.title}</span>
                            {r.main && <span className="rounded-full bg-baro-blue px-2 py-0.5 text-body-3 font-semibold whitespace-nowrap text-white">대표</span>}
                          </span>
                          <span className="mt-0.5 block text-body-3 text-slate-600">
                            완성도 {r.done}% · {r.edited} 고침
                          </span>
                        </span>
                        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border-2", on ? "border-baro-blue bg-baro-blue text-white" : "border-slate-300")}>
                          {on && <Check className="size-4" strokeWidth={3} aria-hidden />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Link href="/zz-home/final/resume" className="mt-3 block text-body-2 font-semibold text-baro-blue">
                  이력서 고치러 가기 ›
                </Link>
              </fieldset>

              <section className="rounded-card bg-white">
                <button type="button" role="checkbox" aria-checked={agree} onClick={() => setAgree(!agree)} className="flex w-full items-center gap-3 px-5 pt-5 pb-2 text-left">
                  <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border-2", agree ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300")}>
                    {agree && <Check className="size-4" strokeWidth={3} aria-hidden />}
                  </span>
                  <span className="text-body-1 font-semibold break-keep text-slate-900">[필수] 개인정보 제3자 제공 동의</span>
                </button>
                <Fold q="내용 보기">
                  <dl className="mx-5 mb-4 space-y-1.5 rounded-xl bg-baro-field px-4 py-3 text-body-3">
                    {consent.map(([k, val]) => (
                      <div key={k} className="flex gap-3">
                        <dt className="w-16 shrink-0 text-slate-600">{k}</dt>
                        <dd className="min-w-0 font-medium break-keep text-slate-900">{val}</dd>
                      </div>
                    ))}
                  </dl>
                </Fold>
              </section>
              <p className="px-1 text-body-3 break-keep text-slate-500">동의하지 않으면 이 공고에 바로 지원할 수 없어요.</p>
            </div>
            <div className="mx-auto w-full max-w-xl border-t border-slate-100 bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={!agree}
                onClick={() => {
                  onApply();
                  setSent(true);
                }}
                className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
              >
                {agree ? "이 이력서로 지원하기" : "동의하면 지원할 수 있어요"}
              </button>
            </div>
          </>
        )
      }
    </SheetFrame>
  );
}


/**
 * 일자리 목록에 끼우는 "바로 지원" 공고 카드(12/9). 목록 카드(parts.tsx JobCard 확정안)와 같은 모양에 파란 "바로 지원" 꼬리표.
 * 사장님 모드에서 올린 공고가 있으면 맨 앞 게시 중 공고를, 없으면 예시 공고를 보인다.
 */
export function DirectCard({ v }: { v: string }) {
  const jobs = useStored<BossJob[]>(JOBS_KEY, "[]");
  const biz = useStored<{ name: string } | null>(BIZ_KEY, "null");
  const job = jobs.find((j) => j.open) ?? DEMO;
  const tags = [job.type, catLabel(job.cat), job.midlife ? "중장년 우대" : "", job.careerAny ? "경력 무관" : ""].filter(Boolean);
  return (
    <article className="rounded-card border border-border bg-white p-6">
      <p className="text-body-2 text-slate-600">
        {biz?.name ?? "행복돌봄센터"} · <span className="font-medium text-slate-800">{job.place.split(" ")[1] ?? "수원시"}</span>
      </p>
      <h3 className="mt-1.5 line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</h3>
      <p className="mt-3 flex flex-wrap gap-1.5">
        <span className="flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-body-3 font-semibold text-baro-blue">
          <Send className="size-3.5" aria-hidden />
          바로 지원
        </span>
        {tags.map((t) => (
          <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
            {t}
          </span>
        ))}
      </p>
      <ul className="mt-4 space-y-2 text-body-1">
        <li className="flex items-center gap-2">
          <Coins className="size-5 shrink-0 text-slate-500" aria-hidden />
          <span className="text-slate-600">{job.payType}</span>
          <span className="font-semibold text-slate-900">{won(job.pay)}원</span>
        </li>
        <li className="flex items-center gap-2 text-slate-800">
          <CalendarDays className="size-5 shrink-0 text-slate-500" aria-hidden />
          {job.days && `${job.days} · `}
          {dateLabel(job.deadline)}
        </li>
        {job.hours && (
          <li className="flex items-center gap-2 text-slate-800">
            <Clock className="size-5 shrink-0 text-slate-500" aria-hidden />
            {job.hours}
          </li>
        )}
      </ul>
      {/* 다른 공고 카드와 같은 두 단추(12/9) */}
      <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
        <SaveButton jobId={`direct-${job.id}`} star={v === "final"} />
        <Link href={`/zz-home/${v}/jobs/direct-${job.id}`} className="flex h-13 items-center justify-center rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-900">
          자세히 보기
        </Link>
      </div>
    </article>
  );
}
