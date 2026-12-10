"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Briefcase, LogOut, Check, ChevronRight, ClipboardList, Clock, Ellipsis, FileText, Headphones, Copy, Home, MapPin, Phone, Plus, ShieldCheck, Smartphone, UserRound, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORIES } from "./categories";
import { BackButton } from "./detail";
import { CategoryIcon, scrollToTop } from "./parts";
import { Art, FinalDuck } from "./duck";
import { SheetFrame } from "./motion";
import { LogoutSheet, Switch, TextScaleRow, useAccount } from "./my";
import { read, subscribe, write } from "./toast";

/*
  확정안 사장님 모드(12/8, 고워크 참고). 마이 맨 위 "사장님 모드로 바꾸기"를 켜면 아래 탭이 사장님용으로 바뀐다.
  탭 넷: 홈(사업자 확인 · 직종 고르고 공고 올리기 · 내 공고 요약) / 공고 관리 / 지원자 / 더보기(구직자 모드로 바꾸기).
  고워크의 "근무 관리"(출퇴근)는 사이트 사장님 보드에 없는 기능이라 지원자 탭으로 바꿨다.
  사이트 사장님 보드(/employer, 12/8 배포)와 같은 흐름: 사업자 확인(사업자등록번호 · 상호 · 대표자) → 공고 올리기(같은 항목) → 지원자 상태(열람 · 연락함 · 합격 · 불합격).
  시안이라 국세청 조회 없이 번호 10자리면 확인한 것으로 하고, 공고 · 지원자는 sessionStorage 에만 둔다. 지원자는 공고를 올리면 예시 둘이 붙는다(가짜 이름).
*/
type Biz = { name: string; no: string; owner: string; at?: number };
/** 12/9: 더보기 업체 정보(공고 쓸 때 미리 채움) · 알림 설정 */
type Shop = { addr: string; tel: string; contact: string };
type Alarm = { apply: boolean; due: boolean };
export type BossJob = { id: string; title: string; cat: string; place: string; type: string; payType: string; pay: number; days: string; hours: string; desc: string; deadline: string; contact: string; midlife: boolean; careerAny: boolean; open: boolean };
type Status = "new" | "viewed" | "contacted" | "hired" | "rejected";
type Applicant = { id: string; jobId: string; name: string; age: number; town: string; career: string; status: Status };

const BIZ_KEY = "zz-boss-biz";
const JOBS_KEY = "zz-boss-jobs";
const APPL_KEY = "zz-boss-applicants";
const SHOP_KEY = "zz-boss-shop";
const ALARM_KEY = "zz-boss-alarm";
export const MODE_KEY = "zz-mode";
const BASE = "/zz-home/final/boss";

const CATS = [...CATEGORIES.filter((c) => c.id !== "all"), { id: "etc", label: "기타" }];
const catLabel = (id: string) => CATS.find((c) => c.id === id)?.label ?? "기타";
const n = (v: number) => v.toLocaleString("ko-KR");
const bizNo = (v: string) => v.replace(/\D/g, "").slice(0, 10).replace(/^(\d{3})(\d{1,2})?(\d{1,5})?$/, (_, a, b, c) => [a, b, c].filter(Boolean).join("-"));

function useJson<T>(key: string, empty: string): T {
  const raw = useSyncExternalStore(subscribe, () => read(key) ?? empty, () => empty);
  return useMemo(() => JSON.parse(raw) as T, [raw]);
}
const useBiz = () => useJson<Biz | null>(BIZ_KEY, "null");
const useJobs = () => useJson<BossJob[]>(JOBS_KEY, "[]");
const useApplicants = () => useJson<Applicant[]>(APPL_KEY, "[]");
const useShop = () => useJson<Shop>(SHOP_KEY, JSON.stringify({ addr: "수원시 영통구 매탄동 123", tel: "031-000-0000", contact: "" }));
const useAlarm = () => useJson<Alarm>(ALARM_KEY, JSON.stringify({ apply: true, due: true }));
const saveJobs = (jobs: BossJob[]) => write(JOBS_KEY, JSON.stringify(jobs));
const saveApplicants = (list: Applicant[]) => write(APPL_KEY, JSON.stringify(list));

// 12/9: 새 지원은 연한 파랑(꽉 찬 파랑은 너무 진해서), 합격은 초록, 불합격은 빨강, 연락함은 주황
const STATUS: Record<Status, { label: string; tone: string }> = {
  new: { label: "새 지원", tone: "bg-blue-50 text-baro-blue" },
  viewed: { label: "열람", tone: "bg-slate-100 text-slate-600" },
  contacted: { label: "연락함", tone: "bg-amber-50 text-amber-700" },
  hired: { label: "합격", tone: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "불합격", tone: "bg-rose-50 text-rose-600" },
};
const PICKED: Record<"contacted" | "hired" | "rejected", string> = {
  contacted: "border-amber-400 bg-amber-50 text-amber-700",
  hired: "border-emerald-500 bg-emerald-50 text-emerald-700",
  rejected: "border-rose-400 bg-rose-50 text-rose-600",
};
/** 시안: 지원자 짧은 이력서(가짜). 지원자 번호 끝자리로 둘 중 하나 */
function profile(a: Applicant) {
  // 12/9: 구직자 화면에서 "바로 지원하기"로 보낸 김영희(시안 회원)
  if (a.id.endsWith("-me"))
    return {
      intro: "사무 일을 오래 했고, 요양보호사 자격을 따서 어르신 돌봄을 하고 싶어요.",
      license: "요양보호사 1급",
      when: "평일 · 바로 출근 가능",
      applied: "방금",
      tel: "010-○○○○-0000",
      careers: [{ company: "○○물산", period: "2012.03 ~ 2024.02", role: "사무 · 행정", work: "거래처 응대, 서류 · 엑셀 정리" }],
      licenses: [{ name: "요양보호사 1급", org: "보건복지부 · 2025" }],
      skills: ["손님 응대", "서류 정리", "어르신 돌봄"],
    };
  const first = a.id.endsWith("-1");
  return first
    ? {
        intro: "어르신 돌봄 3년, 성실하게 오래 일하고 싶어요.",
        license: "요양보호사 1급",
        when: "평일 오전 · 바로 출근 가능",
        applied: "오늘 오전 10:12",
        tel: "010-○○○○-1234",
        careers: [
          { company: "○○주간보호센터", period: "2022.03 ~ 2025.02", role: "요양보호사", work: "어르신 식사 · 산책 · 목욕 도움, 하루 기록 작성" },
          { company: "△△마트", period: "2012.05 ~ 2021.12", role: "계산 · 고객응대", work: "계산대 근무, 고객 문의 응대" },
        ],
        licenses: [
          { name: "요양보호사 1급", org: "보건복지부 · 2021" },
          { name: "2종 보통 운전면허", org: "경찰청" },
        ],
        skills: ["어르신 돌봄", "말벗", "고객응대"],
      }
    : {
        intro: "처음이지만 배우면서 열심히 하겠습니다.",
        license: "없음 · 교육 받을 생각 있어요",
        when: "평일 종일",
        applied: "어제 오후 4:30",
        tel: "010-○○○○-5678",
        careers: [{ company: "가정주부", period: "1995 ~ 지금", role: "집안일 · 가족 돌봄", work: "시부모님을 8년 동안 모셨어요" }],
        licenses: [] as { name: string; org: string }[],
        skills: ["요리", "청소", "부모님 돌봄"],
      };
}
const deadlineLabel = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : v;
};
const chip = (on: boolean) => cn("flex h-11 items-center gap-1.5 rounded-full border px-4 text-body-2 font-semibold", on ? "border-baro-blue bg-blue-50 text-baro-blue" : "border-slate-300 bg-white text-slate-700");

/** 구직자 ↔ 사장님 모드 바꾸기 띠(고워크처럼 진한 바탕에 스위치). 누르면 바로 다른 모드 첫 화면으로 */
/**
 * 모드 바꾸기 배너. 마이 아래쪽(사장님 모드로)과 사장님 더보기 아래쪽(구직자 모드로, 12/9)이 같은 모양.
 * 진한 카드에 3D 그림, 누르면 그 모드로. 큰 글씨에서 "… 모드로 / 바꾸기"로 갈라져 그림 · 틈을 줄인다
 */
export function BossBanner({ to = "boss" }: { to?: "boss" | "seeker" }) {
  const router = useRouter();
  const boss = to === "boss";
  return (
    <button
      type="button"
      onClick={() => {
        write(MODE_KEY, to);
        router.push(boss ? BASE : "/zz-home/final/my");
      }}
      className="flex w-full items-center gap-4 rounded-card bg-slate-800 p-5 text-left [html[data-zz-big]_&]:gap-3"
    >
      <Art name={boss ? "briefcase" : "resume"} className="size-12 shrink-0 [html[data-zz-big]_&]:size-9" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-2 font-medium break-keep text-slate-300">{boss ? "직원을 구하시나요?" : "일자리를 찾으시나요?"}</span>
        <span className="mt-0.5 block text-title-3 font-semibold break-keep text-white">{boss ? "사장님 모드로 바꾸기" : "구직자 모드로 바꾸기"}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </button>
  );
}

const TABS = [
  { id: "home", label: "홈", icon: Home },
  { id: "jobs", label: "공고 관리", icon: ClipboardList },
  { id: "applicants", label: "지원자", icon: Users },
  { id: "more", label: "더보기", icon: Ellipsis },
];

function BossTabBar({ current }: { current: string }) {
  return (
    <>
      <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))] shrink-0" />
      <nav aria-label="사장님 메뉴" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-xl">
          {TABS.map(({ id, label, icon: Icon }) => {
            const on = id === current;
            return (
              <li key={id} className="flex-1">
                <Link
                  href={id === "home" ? BASE : `${BASE}?tab=${id}`}
                  aria-current={on ? "page" : undefined}
                  onClick={on ? (e) => (window.scrollY > 0 ? (e.preventDefault(), scrollToTop()) : undefined) : undefined}
                  className={cn("flex h-[4.5rem] flex-col items-center justify-center gap-1 text-body-3", on ? "font-semibold text-baro-blue" : "font-medium text-slate-600")}
                >
                  <Icon className="size-6" strokeWidth={on ? 2.2 : 1.8} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function Head({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-16 items-center justify-between pr-2 pl-5">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">{title}</h1>
        {right}
      </div>
    </header>
  );
}

function Empty({ title, desc, action, icon: Icon = Briefcase }: { title: string; desc: string; action?: React.ReactNode; icon?: typeof Bell }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <Icon className="size-12 text-slate-300" strokeWidth={1.6} aria-hidden />
      <p className="mt-4 text-body-1 font-semibold text-slate-700">{title}</p>
      <p className="mt-1 text-body-2 break-keep text-slate-500">{desc}</p>
      {action}
    </div>
  );
}

export function BossApp({ tab, cat, job, edit }: { tab: string; cat?: string; job?: string; edit?: string }) {
  if (tab === "new") return <NewJob cat={cat} edit={edit} />;
  if (tab === "biz") return <BizCheck />;
  if (tab === "done") return <Posted job={job} edited={edit === "1"} />;
  if (tab === "alerts") return <BossAlerts />;
  const current = TABS.some((t) => t.id === tab) ? tab : "home";
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      {current === "home" && <BossHome />}
      {current === "jobs" && <JobsTab />}
      {current === "applicants" && <ApplicantsTab job={job} />}
      {current === "more" && <MoreTab />}
      <BossTabBar current={current} />
    </div>
  );
}

/* ── 홈: 사업자 확인 → 직종 그림 고르고 공고 올리기 → 내 공고 요약 ──
   12/9: 문구를 그림 위로 올려 "무엇을 누르는지" 먼저 알리고, 간격을 넓혔다 */
function BossHome() {
  const biz = useBiz();
  const jobs = useJobs();
  const applicants = useApplicants();
  const open = jobs.filter((j) => j.open);
  const fresh = applicants.filter((a) => a.status === "new").length;
  const newest = applicants.filter((a) => a.status === "new").slice(0, 3);
  // 사업자 확인 전이면 공고 올리기 화면이 확인부터 띄우고, 확인 뒤 바로 공고 칸으로 이어진다
  const post = (c?: string) => `${BASE}?tab=new${c ? `&cat=${c}` : ""}`;
  return (
    <>
      <Head
        title="홈"
        right={
          <Link href={`${BASE}?tab=alerts`} aria-label={fresh ? `알림, 새 지원 ${fresh}건` : "알림"} className="relative flex size-12 items-center justify-center text-slate-800">
            <Bell className="size-6" aria-hidden />
            {fresh > 0 && <span aria-hidden className="absolute top-2.5 right-2.5 size-2.5 rounded-full bg-rose-500 ring-2 ring-baro-field" />}
          </Link>
        }
      />
      <div className="space-y-5 px-5 pt-1 pb-8 [html[data-zz-big]_&]:space-y-3">
        {biz ? (
          <div className="flex items-center gap-4 rounded-card bg-white p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ShieldCheck className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{biz.name}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">사업자 확인 완료 · <span className="whitespace-nowrap">{biz.no}</span></span>
            </span>
          </div>
        ) : (
          <Link href={`${BASE}?tab=biz`} className="flex items-center gap-4 rounded-card bg-white p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ShieldCheck className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold text-slate-900">사업자 확인하기</span>
              <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{"공고를 올리려면 사업자 확인이 필요해요"}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
          </Link>
        )}

        <section className="rounded-card bg-white p-6">
          <h2 className="text-title-3 font-bold break-keep text-slate-900">어떤 직원을 구하세요?</h2>
          <p className="mt-1 text-body-2 break-keep text-slate-600">직종을 누르면 바로 공고를 쓸 수 있어요.</p>
          <ul className="mt-6 grid grid-cols-4 gap-x-2 gap-y-5 [html[data-zz-big]_&]:mt-5 [html[data-zz-big]_&]:gap-y-4">
            {CATS.map((c) => (
              <li key={c.id}>
                <Link href={post(c.id)} className="flex flex-col items-center gap-2">
                  <span className="flex aspect-square w-full max-w-16 items-center justify-center rounded-2xl bg-baro-field">
                    <CategoryIcon id={c.id} className="size-9" />
                  </span>
                  <span className="text-center text-body-3 font-medium break-keep text-slate-800">{c.label}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href={post()} className="mt-7 flex h-14 items-center justify-center gap-1.5 rounded-xl [html[data-zz-big]_&]:mt-5 bg-baro-blue text-body-1 font-semibold text-white">
            <Plus className="size-5" aria-hidden />
            공고 올리기
          </Link>
        </section>

        {/* 12/9: 숫자 셋(더보기와 겹쳤다) 대신 새로 지원한 사람을 바로. 사장님이 제일 먼저 할 일이라서 */}
        <section className="rounded-card bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-title-3 font-bold text-slate-900">
              새 지원자 {fresh > 0 && <span className="text-baro-blue">{fresh}</span>}
            </h2>
            {applicants.length > 0 && (
              <Link href={`${BASE}?tab=applicants`} className="flex items-center text-body-2 font-medium text-slate-600">
                전체 보기
                <ChevronRight className="size-5 text-slate-400" aria-hidden />
              </Link>
            )}
          </div>
          {newest.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {newest.map((a) => (
                <li key={a.id}>
                  <Link href={`${BASE}?tab=applicants&job=${a.jobId}`} className="flex items-center gap-3 py-3.5">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-1 font-bold text-slate-700">{a.name.slice(0, 1)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-1 font-semibold text-slate-900">
                        {a.name} <span className="font-medium text-slate-600">· {a.age}세 · {a.town}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-body-2 text-slate-600 [html[data-zz-big]_&]:whitespace-normal">{jobs.find((j) => j.id === a.jobId)?.title}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body-2 break-keep text-slate-600">{jobs.length ? "새로 지원한 사람은 모두 확인했어요." : "공고를 올리면 지원한 사람을 여기서 바로 볼 수 있어요."}</p>
          )}
          {jobs.length > 0 && (
            <Link href={`${BASE}?tab=jobs`} className="mt-4 flex h-13 items-center justify-between rounded-xl bg-baro-field px-4 text-body-1 font-semibold text-slate-900">
              <span>
                게시 중인 공고 <span className="text-baro-blue">{open.length}</span>개
              </span>
              <ChevronRight className="size-5 text-slate-400" aria-hidden />
            </Link>
          )}
        </section>
      </div>
    </>
  );
}

/* ── 공고 관리: 게시 중 / 마감 나눠 보기 · 고치기 · 마감하기(한 번 더 묻는다) · 다시 올리기 ── */
function JobsTab() {
  const jobs = useJobs();
  const applicants = useApplicants();
  const [show, setShow] = useState<"open" | "closed">("open");
  const [asking, setAsking] = useState<string | null>(null);
  const list = jobs.filter((j) => (show === "open" ? j.open : !j.open));
  const setOpen = (id: string, open: boolean) => saveJobs(jobs.map((j) => (j.id === id ? { ...j, open } : j)));
  return (
    <>
      <Head
        title="공고 관리"
        right={
          <Link href={`${BASE}?tab=new`} className="flex h-12 items-center gap-1 px-3 text-body-1 font-semibold text-slate-900">
            <Plus className="size-5" aria-hidden />새 공고
          </Link>
        }
      />
      <div className="flex gap-2 px-5 pb-4">
        {(["open", "closed"] as const).map((k) => {
          const count = jobs.filter((j) => (k === "open" ? j.open : !j.open)).length;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={show === k}
              onClick={() => setShow(k)}
              className={cn("h-11 rounded-full px-5 text-body-2 font-semibold", show === k ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-700")}
            >
              {k === "open" ? "게시 중" : "마감"} {count}
            </button>
          );
        })}
      </div>
      {list.length ? (
        <ul className="space-y-4 px-5 pb-8">
          {list.map((j) => {
            const mine = applicants.filter((a) => a.jobId === j.id);
            const fresh = mine.filter((a) => a.status === "new").length;
            return (
              <li key={j.id} className="rounded-card bg-white p-6">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-title-3 font-bold break-keep text-slate-900">{j.title}</p>
                  {fresh > 0 && <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-body-3 font-semibold text-baro-blue">새 지원 {fresh}</span>}
                </div>
                <dl className="mt-4 space-y-1.5 text-body-2 break-keep">
                  {[
                    ["직종", catLabel(j.cat)],
                    ["급여", `${j.payType} ${n(j.pay)}원`],
                    ["근무", [j.days, j.hours].filter(Boolean).join(" · ") || j.type],
                    ["마감", deadlineLabel(j.deadline)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-3">
                      <dt className="w-9 shrink-0 text-slate-500">{k}</dt>
                      <dd className="font-medium text-slate-800">{v}</dd>
                    </div>
                  ))}
                </dl>
                <Link href={`${BASE}?tab=applicants&job=${j.id}`} className="mt-5 flex h-13 items-center justify-between rounded-xl bg-baro-field px-4 text-body-1 font-semibold text-slate-900">
                  지원자 {mine.length}명 보기
                  <ChevronRight className="size-5 text-slate-400" aria-hidden />
                </Link>
                <Link href={`/zz-home/final/jobs/direct-${j.id}`} className="mt-1 flex h-11 items-center justify-center gap-1 text-body-2 font-medium text-slate-600">
                  구직자에게 보이는 화면
                  <ChevronRight className="size-4 text-slate-400" aria-hidden />
                </Link>
                {asking === j.id ? (
                  <div className="mt-2 rounded-xl bg-rose-50 px-4 py-3">
                    <p className="text-body-2 font-semibold break-keep text-slate-900">이 공고를 마감할까요? 마감하면 더 이상 지원을 받지 않아요.</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setAsking(null)} className="h-12 rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800">
                        그만두기
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(j.id, false);
                          setAsking(null);
                        }}
                        className="h-12 rounded-xl bg-rose-600 text-body-1 font-semibold text-white"
                      >
                        마감하기
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Link href={`${BASE}?tab=new&edit=${j.id}`} className="flex h-12 items-center justify-center rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800">
                      고치기
                    </Link>
                    <button
                      type="button"
                      onClick={() => (j.open ? setAsking(j.id) : setOpen(j.id, true))}
                      className={cn("h-12 rounded-xl border border-slate-300 text-body-1 font-medium", j.open ? "text-rose-600" : "text-slate-800")}
                    >
                      {j.open ? "마감하기" : "다시 올리기"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title={show === "open" ? "게시 중인 공고가 없어요" : "마감한 공고가 없어요"}
          desc={show === "open" ? "새 공고를 올려 보세요." : "마감한 공고는 여기 모여요."}
          action={
            show === "open" && (
              <Link href={`${BASE}?tab=new`} className="mt-5 flex h-12 items-center rounded-xl bg-baro-blue px-6 text-body-1 font-semibold text-white">
                공고 올리기
              </Link>
            )
          }
        />
      )}
    </>
  );
}

/* ── 지원자: 공고별로 모아 보고, 펼치면 짧은 이력서 · 전화하기 · 상태(사이트와 같은 열람 · 연락함 · 합격 · 불합격) ── */
function ApplicantsTab({ job }: { job?: string }) {
  const jobs = useJobs();
  const applicants = useApplicants();
  const [opened, setOpened] = useState<string | null>(null);
  // 번호 복사 알림(12/9): 단추 글자를 바꾸는 대신 아래 탭 위에 토스트로. 포인트 적립 토스트와 같은 모양 · 자리
  const [copied, setCopied] = useState(0);
  // 합격 · 불합격은 지원자 마이페이지에 바로 보여서 한 번 더 묻는다(12/9). 연락함은 바로
  const [asking, setAsking] = useState<{ id: string; s: "hired" | "rejected" } | null>(null);
  const [reading, setReading] = useState<{ a: Applicant; job: BossJob } | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(0), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const shown = jobs.filter((j) => (!job || j.id === job) && applicants.some((a) => a.jobId === j.id));
  const setStatus = (id: string, status: Status) => saveApplicants(applicants.map((a) => (a.id === id ? { ...a, status } : a)));
  return (
    <>
      <Head title="지원자" />
      {job && (
        <div className="px-5 pb-4">
          <Link href={`${BASE}?tab=applicants`} className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-4 text-body-2 font-medium text-slate-700">
            모든 공고 지원자 보기
          </Link>
        </div>
      )}
      {shown.length ? (
        <div className="space-y-5 px-5 pb-8 [html[data-zz-big]_&]:space-y-3">
          {shown.map((j) => (
            <section key={j.id} className="rounded-card bg-white px-6 pt-6 pb-2 [html[data-zz-big]_&]:px-5 [html[data-zz-big]_&]:pt-5">
              <h2 className="text-title-3 font-bold break-keep text-slate-900">{j.title}</h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {applicants
                  .filter((a) => a.jobId === j.id)
                  .map((a) => {
                    const open = opened === a.id;
                    const cv = profile(a);
                    return (
                      <li key={a.id} className="py-5 [html[data-zz-big]_&]:py-4">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => {
                            setOpened(open ? null : a.id);
                            if (a.status === "new") setStatus(a.id, "viewed");
                          }}
                          className="flex w-full items-center gap-3 text-left"
                        >
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
                            <UserRound className="size-6" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-body-1 font-semibold text-slate-900">
                              {a.name} <span className="font-medium text-slate-600">{a.age}세</span>
                            </span>
                            <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
                              {a.town} · {a.career}
                            </span>
                          </span>
                          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-body-3 font-semibold", STATUS[a.status].tone)}>{STATUS[a.status].label}</span>
                        </button>
                        <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
                          <div className="min-h-0 overflow-hidden"><div className="mt-4 rounded-xl bg-baro-field p-5">
                            <p className="text-body-1 break-keep text-slate-900">“{cv.intro}”</p>
                            <dl className="mt-4 space-y-2 text-body-2 break-keep">
                              {[
                                ["경력", a.career],
                                ["자격", cv.license],
                                ["가능", cv.when],
                                ["지원", cv.applied],
                              ].map(([k, v]) => (
                                <div key={k} className="flex gap-3">
                                  <dt className="w-9 shrink-0 text-slate-500">{k}</dt>
                                  <dd className="font-medium text-slate-800">{v}</dd>
                                </div>
                              ))}
                            </dl>
                            <button type="button" onClick={() => setReading({ a, job: j })} className="mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-body-1 font-semibold text-slate-800">
                              <FileText className="size-5" aria-hidden />
                              이력서 보기
                            </button>
                            {/* 12/9: 사이트 사장님 보드처럼 지원자 번호를 보여 주고, 연락은 사장님 휴대폰으로. 앱에선 번호 복사만 */}
                            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white py-2 pr-2 pl-3.5">
                              <p className="flex min-w-0 items-center gap-1.5 text-body-2 font-semibold whitespace-nowrap text-slate-900">
                                <Phone className="size-4 shrink-0 text-slate-500" aria-hidden />
                                {cv.tel}
                              </p>
                              <button
                                type="button"
                                aria-label="번호 복사"
                                onClick={() => {
                                  navigator.clipboard?.writeText(cv.tel).catch(() => {});
                                  setCopied((n) => n + 1);
                                }}
                                className="flex h-10 shrink-0 items-center gap-1 rounded-lg bg-baro-field px-3 text-body-3 font-semibold text-slate-800"
                              >
                                <Copy className="size-4" aria-hidden />
                                복사
                              </button>
                            </div>
                            <p className="mt-6 text-body-2 font-semibold text-slate-700 [html[data-zz-big]_&]:mt-5">지원 결과</p>
                            <p className="mt-0.5 text-body-3 break-keep text-slate-500">연락한 뒤 눌러 주세요. 지원자 마이페이지에 그대로 보여요.</p>
                            <div className="mt-2 grid grid-cols-3 gap-2">
                              {(["contacted", "hired", "rejected"] as const).map((s) => {
                                const on = a.status === s;
                                return (
                                  <button
                                    key={s}
                                    type="button"
                                    aria-pressed={on}
                                    // 연락함은 다시 누르면 풀린다(12/9, 열람으로). 합격 · 불합격은 물어본 뒤 정하고 되돌리지 않는다
                                    onClick={() => (s === "contacted" ? setStatus(a.id, on ? "viewed" : s) : on ? undefined : setAsking({ id: a.id, s }))}
                                    className={cn("flex h-11 items-center justify-center gap-1 rounded-xl border text-body-2 font-semibold", on ? PICKED[s] : "border-slate-300 bg-white text-slate-800")}
                                  >
                                    {on && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                                    {STATUS[s].label}
                                  </button>
                                );
                              })}
                            </div>
                            {asking?.id === a.id && (
                              <div className="mt-3 rounded-xl bg-white p-4">
                                <p className="text-body-1 font-semibold break-keep text-slate-900">
                                  {a.name}님을 {STATUS[asking.s].label}으로 표시할까요?
                                </p>
                                <p className="mt-1 text-body-2 break-keep text-slate-600">지원자 마이페이지에 바로 보여요.</p>
                                <div className="mt-4 grid grid-cols-2 gap-2">
                                  <button type="button" onClick={() => setAsking(null)} className="h-12 rounded-xl border border-slate-300 bg-white text-body-1 font-medium text-slate-800">
                                    그만두기
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStatus(a.id, asking.s);
                                      setAsking(null);
                                    }}
                                    className={cn("h-12 rounded-xl text-body-1 font-semibold text-white", asking.s === "hired" ? "bg-emerald-600" : "bg-rose-600")}
                                  >
                                    {STATUS[asking.s].label}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div></div>
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Empty title="아직 지원자가 없어요" desc="공고를 올리면 지원자가 여기 모여요." />
      )}
      {reading && <ResumeSheet a={reading.a} job={reading.job} onClose={() => setReading(null)} />}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-5">
        {copied > 0 && (
          <p key={copied} className="zz-toast flex w-full max-w-md items-center gap-2.5 rounded-2xl bg-slate-900/95 px-4 py-3.5 text-body-1 font-semibold text-white shadow-lg">
            <Check className="size-5 shrink-0 text-blue-300" strokeWidth={2.8} aria-hidden />
            번호를 복사했어요
          </p>
        )}
      </div>
    </>
  );
}

/** 지원자 이력서(12/9). 구직자 쪽 이력서 미리보기와 같은 종이 모양. 시안이라 가짜 내용 */
function ResumeSheet({ a, job, onClose }: { a: Applicant; job: BossJob; onClose: () => void }) {
  const cv = profile(a);
  const block = (name: string, children: React.ReactNode) => (
    <section className="mt-10 [html[data-zz-big]_&]:mt-7">
      <h3 className="border-b border-slate-300 pb-2 text-body-1 font-bold text-slate-900">{name}</h3>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  );
  return (
    <SheetFrame page label={`${a.name} 이력서`} onClose={onClose}>
      {(close) => (
        <>
          <div className="mx-auto flex h-[calc(3.5rem+env(safe-area-inset-top))] w-full max-w-xl shrink-0 items-center justify-between pt-[env(safe-area-inset-top)] pr-2 pl-5">
            <h2 className="min-w-0 truncate text-body-1 font-semibold text-slate-900">{a.name} 이력서</h2>
            <button type="button" aria-label="닫기" onClick={close} className="flex size-12 shrink-0 items-center justify-center text-slate-800">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto bg-baro-field px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <p className="mb-3 px-1 text-body-2 break-keep text-slate-600">
              <b className="font-semibold text-slate-800">{job.title}</b> 공고에 {cv.applied} 지원했어요.
            </p>
            <article className="rounded-lg bg-white px-5 py-8 shadow-[0_2px_12px_rgba(15,23,42,0.08)] [html[data-zz-big]_&]:py-6">
              <p className="text-center text-title-3 font-bold tracking-[0.3em] text-slate-900">이력서</p>
              <div className="mt-7 flex gap-3.5 [html[data-zz-big]_&]:mt-5">
                <span className="flex h-22 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 text-slate-400">
                  <UserRound className="size-8" aria-hidden />
                  <span className="text-caption-1">사진</span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-title-3 font-bold text-slate-900">{a.name}</p>
                  <p className="mt-0.5 text-body-3 text-slate-700">
                    만 {a.age}세
                    <span className="block">
                      희망 <b className="font-semibold text-slate-900">{catLabel(job.cat)}</b>
                    </span>
                  </p>
                  <dl className="mt-2 grid grid-cols-[3.25rem_1fr] gap-y-1 text-body-3">
                    <dt className="text-slate-500">휴대폰</dt>
                    <dd className="whitespace-nowrap text-slate-900">{cv.tel}</dd>
                    <dt className="text-slate-500">사는 곳</dt>
                    <dd className="text-slate-900">수원시 {a.town}</dd>
                    <dt className="text-slate-500">가능</dt>
                    <dd className="break-keep text-slate-900">{cv.when}</dd>
                  </dl>
                </div>
              </div>
              {block("한 줄 소개", <p className="text-body-2 break-keep text-slate-900">{cv.intro}</p>)}
              {block(
                "경력",
                cv.careers.map((c) => (
                  <div key={c.company}>
                    <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="text-body-1 font-semibold whitespace-nowrap text-slate-900">{c.company}</span>
                      <span className="shrink-0 text-body-3 text-slate-600">{c.period}</span>
                    </p>
                    <p className="text-body-2 text-slate-700">{c.role}</p>
                    <p className="mt-1 text-body-2 break-keep text-slate-800">{c.work}</p>
                  </div>
                )),
              )}
              {block(
                "보유 자격",
                cv.licenses.length ? (
                  cv.licenses.map((l) => (
                    <p key={l.name} className="flex justify-between gap-2 text-body-2">
                      <span className="font-medium text-slate-900">{l.name}</span>
                      <span className="text-slate-600">{l.org}</span>
                    </p>
                  ))
                ) : (
                  <p className="text-body-2 text-slate-600">아직 없어요</p>
                ),
              )}
              {block(
                "잘하는 것",
                <p className="flex flex-wrap gap-1.5">
                  {cv.skills.map((k) => (
                    <span key={k} className="rounded-full bg-slate-100 px-3 py-1 text-body-3 font-medium text-slate-800">
                      {k}
                    </span>
                  ))}
                </p>,
              )}
            </article>
          </div>
        </>
      )}
    </SheetFrame>
  );
}

/* ── 더보기: 구직자 모드로 바꾸기 · 사업장 · 인증 · 고객센터 ── */
function MoreTab() {
  const biz = useBiz();
  const jobs = useJobs();
  const applicants = useApplicants();
  const account = useAccount();
  const shop = useShop();
  const alarm = useAlarm();
  const [editing, setEditing] = useState(false);
  const [logout, setLogout] = useState(false);
  return (
    <>
      <Head title="더보기" />
      <div className="space-y-4 px-5 pt-4 pb-6">
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
              <UserRound className="size-7" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold break-keep text-slate-900">{biz?.name ?? `${account.name} 사장님`}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">{biz ? `대표 ${biz.owner}` : "사업자 확인 전이에요"}</span>
            </span>
          </div>
          <ul className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-baro-field py-3 text-center">
            {[
              { label: "채용", value: applicants.filter((a) => a.status === "hired").length },
              { label: "게시 중", value: jobs.filter((j) => j.open).length },
              { label: "지원자", value: applicants.length },
            ].map((s) => (
              <li key={s.label}>
                <span className="block text-title-2 font-bold text-slate-900">{s.value}</span>
                <span className="text-body-3 text-slate-600">{s.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">인증</h2>
          <ul className="pb-2">
            <MoreRow href="/zz-home/final/my/account" icon={Smartphone} title="휴대폰 인증" value="인증 완료" />
            <MoreRow href={`${BASE}?tab=biz`} icon={ShieldCheck} title="사업자 확인" value={biz ? "확인 완료" : "미확인"} strong={!biz} />
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">업체 정보</h2>
          <p className="px-5 text-body-2 break-keep text-slate-600">공고를 쓸 때 미리 채워 드려요.</p>
          <ul className="py-2">
            {[
              { icon: MapPin, title: "주소", value: shop.addr },
              { icon: Phone, title: "대표 번호", value: shop.tel },
              { icon: UserRound, title: "공고 담당자", value: shop.contact },
            ].map(({ icon: Icon, title, value }) => (
              <li key={title}>
                <button type="button" onClick={() => setEditing(true)} className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left">
                  <Icon className="size-6 shrink-0 text-slate-700" aria-hidden />
                  <span className="shrink-0 text-body-1 font-medium text-slate-900">{title}</span>
                  <span className={cn("min-w-0 flex-1 text-right text-body-2 break-keep", value ? "text-slate-600" : "font-semibold text-baro-blue-600")}>{value || "입력하기"}</span>
                  <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">알림 설정</h2>
          <ul className="pb-2">
            {[
              { k: "apply" as const, title: "새 지원자 알림", desc: "누가 지원하면 바로 알려 드려요" },
              { k: "due" as const, title: "마감 알림", desc: "공고 마감 3일 전에 알려 드려요" },
            ].map((r) => (
              <li key={r.k}>
                <button type="button" role="switch" aria-checked={alarm[r.k]} onClick={() => write(ALARM_KEY, JSON.stringify({ ...alarm, [r.k]: !alarm[r.k] }))} className="flex w-full items-center gap-4 px-5 py-3.5 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-medium text-slate-900">{r.title}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{r.desc}</span>
                  </span>
                  <Switch on={alarm[r.k]} />
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* 12/10: 구직자 마이와 같은 기본 항목(글자 크기 · 내 정보 · 고객센터 · 로그아웃) */}
        <section className="rounded-card bg-white">
          <TextScaleRow />
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">내 계정</h2>
          <ul className="pb-2">
            <MoreRow href="/zz-home/final/my/account" icon={UserRound} title="내 정보" />
            <MoreRow href="/zz-home/final/my/help" icon={Headphones} title="고객센터" />
            <li>
              <button type="button" onClick={() => setLogout(true)} className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left">
                <LogOut className="size-6 shrink-0 text-slate-700" aria-hidden />
                <span className="min-w-0 flex-1 text-body-1 font-medium text-slate-900">로그아웃</span>
                <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
              </button>
            </li>
          </ul>
        </section>
        {/* 12/9: 맨 위 스위치 띠 대신, 마이의 사장님 모드 배너와 짝인 카드로 아래쪽에 */}
        <BossBanner to="seeker" />
        <p className="px-1 text-body-3 text-slate-500">이용약관 · 개인정보처리방침 · 버전 1.0.0</p>
      </div>
      {editing && <ShopSheet onClose={() => setEditing(false)} />}
      {logout && <LogoutSheet note="올린 공고와 지원자는 그대로 남아 있어요. 다시 로그인하면 이어서 볼 수 있어요." onClose={() => setLogout(false)} />}
    </>
  );
}

function MoreRow({ href, icon: Icon, title, value, strong = false }: { href: string; icon: typeof Bell; title: string; value?: string; strong?: boolean }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-5 py-2">
        <Icon className="size-6 shrink-0 text-slate-700" aria-hidden />
        <span className="min-w-0 flex-1 text-body-1 font-medium text-slate-900">{title}</span>
        {value && <span className={cn("shrink-0 text-body-2", strong ? "font-semibold text-baro-blue-600" : "text-slate-500")}>{value}</span>}
        <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
      </Link>
    </li>
  );
}

/* ── 공고 올린 뒤(12/9): 잘 올라갔는지 알리고, 구직자에게 보이는 모습을 미리 보여 준다 ── */
function Posted({ job: id, edited }: { job?: string; edited: boolean }) {
  const jobs = useJobs();
  const job = jobs.find((j) => j.id === id);
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white zz-tight">
      <div className="flex-1 px-5 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-6">
        <div className="flex flex-col items-center text-center">
          <FinalDuck stage={4} priority className="zz-grow size-36" />
          <h1 className="mt-4 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">{edited ? "고친 내용을 저장했어요" : "공고를 올렸어요!"}</h1>
          <p className="mt-2 text-body-1 break-keep text-slate-600">{edited ? "구직자에게도 바로 바뀐 내용으로 보여요." : "지원자가 생기면 알림으로 바로 알려 드려요."}</p>
        </div>
        {job && (
          <section className="mt-8 [html[data-zz-big]_&]:mt-6">
            <p className="px-1 text-body-2 font-semibold text-slate-700">구직자에게 이렇게 보여요</p>
            <div className="mt-2 rounded-card border border-slate-200 bg-white p-5 shadow-[0_4px_16px_rgba(15,23,42,0.06)]">
              <div className="flex items-start gap-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-baro-field">
                  <CategoryIcon id={job.cat} className="size-8" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body-3 font-medium text-slate-600">{catLabel(job.cat)}</span>
                  <span className="mt-0.5 block text-body-1 font-semibold break-keep text-slate-900">{job.title}</span>
                </span>
              </div>
              <p className="mt-3 text-title-3 font-bold text-slate-900">
                {job.payType} {n(job.pay)}원
              </p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {[job.place.split(" ").slice(0, 2).join(" "), job.type, job.days, job.midlife ? "중장년 우대" : "", job.careerAny ? "경력 무관" : ""].filter(Boolean).map((t) => (
                  <li key={t} className="rounded-full bg-baro-field px-3 py-1 text-body-3 font-medium text-slate-700">
                    {t}
                  </li>
                ))}
              </ul>
              {job.deadline && <p className="mt-3 text-body-2 text-slate-600">{deadlineLabel(job.deadline)}까지 지원받아요</p>}
            </div>
            {/* 12/9: 구직자 상세(바로 지원하기)를 그대로 열어 본다 */}
            <Link href={`/zz-home/final/jobs/direct-${job.id}`} className="mt-3 flex h-12 items-center justify-center gap-1 text-body-2 font-semibold text-baro-blue">
              구직자 화면으로 열어 보기
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </section>
        )}
      </div>
      <div className="sticky bottom-0 space-y-1 border-t border-slate-100 bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.05)]">
        <Link href={`${BASE}?tab=jobs`} className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          공고 관리로 가기
        </Link>
        {!edited && (
          <Link href={`${BASE}?tab=new`} className="flex h-13 items-center justify-center rounded-xl text-body-1 font-semibold text-slate-700">
            공고 하나 더 올리기
          </Link>
        )}
      </div>
    </div>
  );
}

/* ── 사장님 알림(12/9): 구직자 알림 대신 새 지원 · 마감 앞둔 공고. 지원자 · 공고에서 바로 만든다 ── */
function BossAlerts() {
  const jobs = useJobs();
  const applicants = useApplicants();
  const alarm = useAlarm();
  const [today] = useState(() => Date.now());
  const items = [
    ...(alarm.apply
      ? applicants
          .filter((a) => a.status === "new")
          .map((a) => {
            const job = jobs.find((j) => j.id === a.jobId);
            return { id: a.id, kind: "apply" as const, title: `${a.name}님(${a.age}세)이 지원했어요`, sub: job?.title ?? "", when: profile(a).applied, href: `${BASE}?tab=applicants&job=${a.jobId}` };
          })
      : []),
    ...(alarm.due
      ? jobs
          .filter((j) => j.open && j.deadline)
          // 날짜끼리 뺀다(시각을 섞으면 이틀 남았는데 "3일"로 나왔다)
          .map((j) => ({ j, left: Math.round((new Date(`${j.deadline}T00:00:00`).getTime() - new Date(today).setHours(0, 0, 0, 0)) / 86400000) }))
          .filter(({ left }) => left >= 0 && left <= 3)
          .map(({ j, left }) => ({ id: `due-${j.id}`, kind: "due" as const, title: left ? `공고 마감이 ${left}일 남았어요` : "오늘 공고가 마감돼요", sub: j.title, when: "마감 전 알림", href: `${BASE}?tab=jobs` }))
      : []),
  ];
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <BackButton fallback={BASE} />
      </header>
      <h1 className="px-5 pt-2 pb-4 text-title-1 font-bold tracking-[-0.02em] text-slate-900">알림</h1>
      {items.length ? (
        <ul className="space-y-2 px-5 pt-2 pb-8">
          {items.map((it) => (
            <li key={it.id}>
              <Link href={it.href} className="flex items-start gap-3.5 rounded-card bg-white p-5">
                <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", it.kind === "apply" ? "bg-blue-50 text-baro-blue" : "bg-amber-50 text-amber-600")}>
                  {it.kind === "apply" ? <UserRound className="size-5" aria-hidden /> : <Clock className="size-5" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body-1 font-semibold break-keep text-slate-900">{it.title}</span>
                  <span className="mt-0.5 block truncate text-body-2 text-slate-600 [html[data-zz-big]_&]:whitespace-normal">{it.sub}</span>
                  <span className="mt-1 block text-body-3 text-slate-500">{it.when}</span>
                </span>
                <ChevronRight className="mt-3 size-5 shrink-0 text-slate-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          icon={Bell}
          title="새 알림이 없어요"
          desc={alarm.apply || alarm.due ? "지원자가 생기거나 공고 마감이 다가오면 알려 드려요." : "알림을 모두 꺼 두셨어요. 더보기에서 다시 켤 수 있어요."}
        />
      )}
    </div>
  );
}

/* ── 업체 정보(12/9): 공고 쓸 때 근무지 · 담당자를 미리 채워 준다 ── */
function ShopSheet({ onClose }: { onClose: () => void }) {
  const shop = useShop();
  const [v, setV] = useState(shop);
  return (
    <SheetFrame label="업체 정보" onClose={onClose} closeButton={false} className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-title-3 font-semibold text-slate-900">업체 정보</h2>
              <p className="mt-1 text-body-2 break-keep text-slate-600">공고를 쓸 때 근무지와 담당자를 미리 채워 드려요.</p>
            </div>
            <button type="button" aria-label="닫기" onClick={close} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mt-5 space-y-5">
            <Field label="주소">
              <input value={v.addr} onChange={(e) => setV({ ...v, addr: e.target.value })} placeholder="예: 수원시 영통구 매탄동 123" className={INPUT} />
            </Field>
            <Field label="대표 번호">
              <input inputMode="tel" value={v.tel} onChange={(e) => setV({ ...v, tel: e.target.value })} placeholder="예: 031-000-0000" className={INPUT} />
            </Field>
            <Field label="공고 담당자" optional>
              <input value={v.contact} onChange={(e) => setV({ ...v, contact: e.target.value })} placeholder="예: 이시안 실장 010-0000-0000" className={INPUT} />
            </Field>
          </div>
          <button
            type="button"
            onClick={() => {
              write(SHOP_KEY, JSON.stringify({ addr: v.addr.trim(), tel: v.tel.trim(), contact: v.contact.trim() }));
              close();
            }}
            className="mt-7 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white [html[data-zz-big]_&]:mt-5"
          >
            저장하기
          </button>
        </>
      )}
    </SheetFrame>
  );
}

/* ── 사업자 확인: 사이트와 같은 세 칸. 시안은 번호 10자리면 확인 ── */
function BizCheck({ next }: { next?: string }) {
  const router = useRouter();
  const biz = useBiz();
  const [no, setNo] = useState("");
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const [again, setAgain] = useState(false);
  const ok = no.replace(/\D/g, "").length === 10 && name.trim() && owner.trim();
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white zz-tight">
      <header className="pt-[env(safe-area-inset-top)]">
        <BackButton fallback={BASE} />
      </header>
      <div className="flex-1 px-5 pb-6">
        <h1 className="pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">사업자 확인</h1>
        <p className="mt-2 text-body-1 break-keep text-slate-600">사업자를 확인하면 바로 구인 공고를 올릴 수 있어요.</p>
        {biz ? (
          // 12/9: 확인한 내용을 한눈에. 정보가 바뀌면 다시 확인할 수 있게
          <>
            <section className="mt-6 rounded-card border border-slate-200 p-5">
              <p className="flex items-center gap-2 text-body-1 font-semibold text-emerald-700">
                <span className="flex size-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Check className="size-4" strokeWidth={3} aria-hidden />
                </span>
                확인 완료 · 정상 영업 중
              </p>
              <dl className="mt-4 space-y-3 text-body-1">
                {[
                  ["상호", biz.name],
                  ["사업자등록번호", biz.no],
                  ["대표자", biz.owner],
                  ["확인한 날", biz.at ? new Date(biz.at).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" }) : "오늘"],
                ].map(([k, v]) => (
                  <div key={k} className="flex gap-3">
                    <dt className="w-28 shrink-0 text-slate-600">{k}</dt>
                    <dd className="min-w-0 flex-1 font-semibold break-keep text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
            {again ? (
              <div className="mt-4 rounded-xl bg-baro-field p-4">
                <p className="text-body-1 font-semibold text-slate-900">사업자 정보를 다시 확인할까요?</p>
                <p className="mt-1 text-body-2 break-keep text-slate-600">올린 공고는 그대로 남아요. 다시 확인하기 전까지 새 공고는 올릴 수 없어요.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setAgain(false)} className="h-12 rounded-xl bg-white text-body-1 font-semibold text-slate-800">
                    그만두기
                  </button>
                  <button type="button" onClick={() => write(BIZ_KEY, "null")} className="h-12 rounded-xl bg-slate-800 text-body-1 font-semibold text-white">
                    다시 확인하기
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setAgain(true)} className="mt-3 flex h-12 w-full items-center justify-center text-body-2 font-medium text-slate-600 underline underline-offset-4">
                정보가 바뀌었나요? 다시 확인하기
              </button>
            )}
          </>
        ) : (
          <div className="mt-6 space-y-5">
            <Field label="사업자등록번호">
              <input inputMode="numeric" value={no} onChange={(e) => setNo(bizNo(e.target.value))} placeholder="000-00-00000" className={INPUT} />
            </Field>
            <Field label="상호(가게 · 회사 이름)">
              <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
            </Field>
            <Field label="대표자 이름">
              <input value={owner} onChange={(e) => setOwner(e.target.value)} className={INPUT} />
            </Field>
            <p className="text-body-2 break-keep text-slate-500">국세청에 등록된 사업자인지 확인해요. 휴폐업한 사업자는 공고를 올릴 수 없어요.</p>
          </div>
        )}
      </div>
      <div className="sticky bottom-0 bg-white px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {biz ? (
          <Link href={next ?? BASE} className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            {next ? "공고 올리러 가기" : "사장님 홈으로"}
          </Link>
        ) : (
          <button
            type="button"
            disabled={!ok}
            onClick={() => {
              write(BIZ_KEY, JSON.stringify({ name: name.trim(), no, owner: owner.trim(), at: Date.now() }));
              router.replace(next ?? BASE);
            }}
            className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            확인하기
          </button>
        )}
      </div>
    </div>
  );
}

const INPUT = "h-13 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400 focus:border-baro-blue focus:outline-none";
const AREA = "min-h-28 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400 focus:border-baro-blue focus:outline-none";

function Field({ label, optional = false, children }: { label: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-body-2 font-semibold text-slate-800">
        {label}
        {optional && <span className="ml-1 font-medium text-slate-500">(선택)</span>}
      </span>
      {children}
    </label>
  );
}

function Chips({ label, options, value, onChange }: { label: string; options: { id: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-body-2 font-semibold text-slate-800">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={chip(value === o.id)}
          >
            {value === o.id && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const plain = (xs: string[]) => xs.map((x) => ({ id: x, label: x }));

/* ── 공고 올리기 · 고치기: 사이트 사장님 보드와 같은 항목을 세 단계로 나눴다(12/9).
   한 화면에 열두 칸이면 길고 부담스러워서 ① 어떤 일 ② 언제 · 어디서 ③ 급여 · 마감. 사업자 확인 전이면 확인부터 ── */
const MIN_WAGE = 10320; // 2026년 최저시급
const STEPS = ["어떤 일인가요?", "언제, 어디서 일하나요?", "급여와 마감을 정해 주세요"];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DUE = [
  { label: "1주 뒤", days: 7 },
  { label: "2주 뒤", days: 14 },
  { label: "한 달 뒤", days: 30 },
];

function NewJob({ cat: start, edit }: { cat?: string; edit?: string }) {
  const router = useRouter();
  const biz = useBiz();
  const jobs = useJobs();
  const applicants = useApplicants();
  const [f, setF] = useState(() => {
    const old = edit ? (JSON.parse(read(JOBS_KEY) ?? "[]") as BossJob[]).find((j) => j.id === edit) : undefined;
    if (old) return { ...old, pay: String(old.pay) };
    // 12/9: 더보기 업체 정보의 주소 · 담당자를 미리 채운다
    const shop = JSON.parse(read(SHOP_KEY) ?? "null") as Shop | null;
    return { title: "", cat: start ?? "", place: shop?.addr ?? "수원시 영통구 매탄동 123", type: "시간제", payType: "시급", pay: "", days: "", hours: "", desc: "", deadline: "", contact: shop?.contact ?? "", midlife: true, careerAny: false };
  });
  const [step, setStep] = useState(0);
  const [pickDate, setPickDate] = useState(false);
  const [today] = useState(() => Date.now());
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  if (!biz) return <BizCheck next={`${BASE}?tab=new${start ? `&cat=${start}` : ""}`} />;
  const editing = edit && "id" in f;
  const pay = Number(f.pay);
  const ready = [f.title.trim() && f.cat && f.desc.trim(), f.place.trim(), pay > 0 && f.deadline];
  const last = step === STEPS.length - 1;
  const submit = () => {
    if (editing) {
      saveJobs(jobs.map((j) => (j.id === edit ? { ...j, ...f, title: f.title.trim(), place: f.place.trim(), pay, contact: f.contact.trim() } : j)));
      return router.replace(`${BASE}?tab=done&job=${edit}&edit=1`);
    }
    const id = `b${Date.now().toString(36)}`;
    const job: BossJob = { id, ...f, title: f.title.trim(), place: f.place.trim(), pay, contact: f.contact.trim(), open: true };
    saveJobs([job, ...jobs]);
    // 시안: 올리자마자 예시 지원자 둘(가짜 이름)이 붙어 지원자 화면을 볼 수 있게
    saveApplicants([
      { id: `${id}-1`, jobId: id, name: "김○○", age: 63, town: "영통구", career: `${catLabel(f.cat)} 경력 3년`, status: "new" },
      { id: `${id}-2`, jobId: id, name: "박○○", age: 58, town: "팔달구", career: "경력 없음", status: "new" },
      ...applicants,
    ]);
    router.replace(`${BASE}?tab=done&job=${id}`);
  };
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white zz-tight">
      <header className="sticky top-0 z-10 bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <BackButton fallback={BASE} />
          <span className="text-body-2 font-medium text-slate-600">
            {step + 1} / {STEPS.length}
          </span>
        </div>
        <div className="mx-5 h-1.5 overflow-hidden rounded-full bg-slate-200">
          <span className="block h-full rounded-full bg-baro-blue transition-[width] duration-300" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </header>
      <div key={step} className="zz-swap flex-1 space-y-7 px-5 pt-6 pb-10 [html[data-zz-big]_&]:space-y-6 [html[data-zz-big]_&]:pt-5">
        <div>
          <p className="text-body-2 font-semibold text-baro-blue">{editing ? "공고 고치기" : `${biz.name} 이름으로 올라가요`}</p>
          <h1 className="mt-1 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">{STEPS[step]}</h1>
        </div>
        {step === 0 && (
          <>
            <Chips label="직종" options={CATS} value={f.cat} onChange={(v) => set("cat", v)} />
            <Field label="제목">
              <input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="예: 주간 요양보호사 구해요" className={INPUT} />
            </Field>
            <Field label="하는 일">
              <textarea value={f.desc} onChange={(e) => set("desc", e.target.value)} placeholder="예: 어르신 식사와 산책을 도와 드려요" className={AREA} />
            </Field>
          </>
        )}
        {step === 1 && (
          <>
            <Field label="근무지">
              <input value={f.place} onChange={(e) => set("place", e.target.value)} placeholder="예: 수원시 영통구 매탄동" className={INPUT} />
            </Field>
            <Chips label="근무 형태" options={plain(["정규직", "시간제", "계약직", "일용직"])} value={f.type} onChange={(v) => set("type", v)} />
            <Chips label="근무 요일" options={plain(["월~금", "주말", "요일 협의"])} value={f.days} onChange={(v) => set("days", v)} />
            <Field label="근무 시간" optional>
              <input value={f.hours} onChange={(e) => set("hours", e.target.value)} placeholder="예: 09:00~13:00" className={INPUT} />
            </Field>
          </>
        )}
        {step === 2 && (
          <>
            <div>
              <Chips label="급여" options={plain(["시급", "일급", "월급"])} value={f.payType} onChange={(v) => set("payType", v)} />
              <div className="relative mt-3">
                <input
                  inputMode="numeric"
                  value={f.pay ? n(pay) : ""}
                  onChange={(e) => set("pay", e.target.value.replace(/\D/g, "").slice(0, 9))}
                  placeholder={f.payType === "시급" ? n(MIN_WAGE) : f.payType === "일급" ? "100,000" : "2,200,000"}
                  aria-label="급여 금액"
                  className={cn(INPUT, "pr-10 text-right text-title-3 font-semibold")}
                />
                <span className="absolute top-1/2 right-4 -translate-y-1/2 text-body-1 font-medium text-slate-600">원</span>
              </div>
              {f.payType === "시급" && (
                <p className={cn("mt-2 text-body-2 break-keep", pay > 0 && pay < MIN_WAGE ? "font-semibold text-rose-600" : "text-slate-500")}>
                  {pay > 0 && pay < MIN_WAGE ? `2026년 최저시급 ${n(MIN_WAGE)}원보다 적어요.` : `2026년 최저시급은 ${n(MIN_WAGE)}원이에요.`}
                </p>
              )}
            </div>
            <fieldset>
              <legend className="mb-2 text-body-2 font-semibold text-slate-800">마감일</legend>
              <div className="flex flex-wrap gap-2">
                {DUE.map((d) => {
                  const v = ymd(new Date(today + d.days * 864e5));
                  const on = !pickDate && f.deadline === v;
                  return (
                    <button
                      key={d.label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setPickDate(false);
                        set("deadline", v);
                      }}
                      className={chip(on)}
                    >
                      {on && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                      {d.label}
                    </button>
                  );
                })}
                <button type="button" aria-pressed={pickDate} onClick={() => setPickDate(true)} className={chip(pickDate)}>
                  {pickDate && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                  날짜 고르기
                </button>
              </div>
              {pickDate && <input type="date" value={f.deadline} onChange={(e) => set("deadline", e.target.value)} aria-label="마감 날짜" className={cn(INPUT, "mt-3")} />}
              {f.deadline && <p className="mt-2 text-body-2 font-medium text-slate-700">{deadlineLabel(f.deadline)}까지 지원을 받아요.</p>}
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-body-2 font-semibold text-slate-800">
                우대 사항 <span className="font-medium text-slate-500">(선택)</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {([["midlife", "중장년 환영"], ["careerAny", "경력 무관"]] as const).map(([k, label]) => (
                  <button key={k} type="button" role="checkbox" aria-checked={f[k]} onClick={() => set(k, !f[k])} className={chip(f[k])}>
                    {f[k] && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <Field label="담당자 이름" optional>
              <input value={f.contact} onChange={(e) => set("contact", e.target.value)} className={INPUT} />
            </Field>
          </>
        )}
      </div>
      <div className="sticky bottom-0 grid grid-cols-[auto_1fr] gap-2 border-t border-slate-100 bg-white px-5 pt-3 shadow-[0_-8px_16px_-8px_rgba(15,23,42,0.08)] pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => (step ? setStep(step - 1) : router.back())}
          className="h-14 rounded-xl border border-slate-300 px-6 text-body-1 font-medium text-slate-800"
        >
          {step ? "이전" : "취소"}
        </button>
        <button
          type="button"
          disabled={!ready[step]}
          onClick={() => (last ? submit() : (setStep(step + 1), scrollTo(0, 0)))}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {last ? (editing ? "고친 내용 저장하기" : "공고 올리기") : "다음"}
        </button>
      </div>
    </div>
  );
}
