"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Briefcase, Check, ChevronRight, ClipboardList, Ellipsis, Headphones, Home, Plus, ShieldCheck, Smartphone, UserRound, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORIES } from "./categories";
import { BackButton } from "./detail";
import { CategoryIcon, scrollToTop } from "./parts";
import { Art } from "./duck";
import { Switch, useAccount } from "./my";
import { read, subscribe, write } from "./toast";

/*
  확정안 사장님 모드(12/8, 고워크 참고). 마이 맨 위 "사장님 모드로 바꾸기"를 켜면 아래 탭이 사장님용으로 바뀐다.
  탭 넷: 홈(사업자 확인 · 직종 고르고 공고 올리기 · 내 공고 요약) / 공고 관리 / 지원자 / 더보기(구직자 모드로 바꾸기).
  고워크의 "근무 관리"(출퇴근)는 사이트 사장님 보드에 없는 기능이라 지원자 탭으로 바꿨다.
  사이트 사장님 보드(/employer, 12/8 배포)와 같은 흐름: 사업자 확인(사업자등록번호 · 상호 · 대표자) → 공고 올리기(같은 항목) → 지원자 상태(열람 · 연락함 · 합격 · 불합격).
  시안이라 국세청 조회 없이 번호 10자리면 확인한 것으로 하고, 공고 · 지원자는 sessionStorage 에만 둔다. 지원자는 공고를 올리면 예시 둘이 붙는다(가짜 이름).
*/
type Biz = { name: string; no: string; owner: string };
export type BossJob = { id: string; title: string; cat: string; place: string; type: string; payType: string; pay: number; days: string; hours: string; desc: string; deadline: string; contact: string; midlife: boolean; careerAny: boolean; open: boolean };
type Status = "new" | "viewed" | "contacted" | "hired" | "rejected";
type Applicant = { id: string; jobId: string; name: string; age: number; town: string; career: string; status: Status };

const BIZ_KEY = "zz-boss-biz";
const JOBS_KEY = "zz-boss-jobs";
const APPL_KEY = "zz-boss-applicants";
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
const saveJobs = (jobs: BossJob[]) => write(JOBS_KEY, JSON.stringify(jobs));
const saveApplicants = (list: Applicant[]) => write(APPL_KEY, JSON.stringify(list));

const STATUS: Record<Status, { label: string; tone: string }> = {
  new: { label: "새 지원", tone: "bg-baro-blue text-white" },
  viewed: { label: "열람", tone: "bg-baro-field text-slate-700" },
  contacted: { label: "연락함", tone: "bg-baro-field text-slate-700" },
  hired: { label: "합격", tone: "bg-slate-800 text-white" },
  rejected: { label: "불합격", tone: "bg-baro-field text-slate-500" },
};

/** 구직자 ↔ 사장님 모드 바꾸기 띠(고워크처럼 진한 바탕에 스위치). 누르면 바로 다른 모드 첫 화면으로 */
export function ModeBand({ to }: { to: "boss" | "seeker" }) {
  const router = useRouter();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={false}
      onClick={() => {
        write(MODE_KEY, to);
        router.push(to === "boss" ? BASE : "/zz-home/final/my");
      }}
      className="flex min-h-16 w-full items-center justify-between gap-3 bg-slate-800 px-5 py-3 text-left"
    >
      <span className="text-body-1 font-semibold text-white">{to === "boss" ? "사장님 모드로 바꾸기" : "구직자 모드로 바꾸기"}</span>
      <Switch on={false} />
    </button>
  );
}

/** 마이 아래쪽 사장님 모드 배너. 진한 카드에 가방 그림, 누르면 사장님 모드로. 큰 글씨에서 "사장님 모드로 / 바꾸기"로 갈라져 그림 · 틈을 줄인다 */
export function BossBanner() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        write(MODE_KEY, "boss");
        router.push(BASE);
      }}
      className="flex w-full items-center gap-4 rounded-card bg-slate-800 p-5 text-left [html[data-zz-big]_&]:gap-3"
    >
      <Art name="briefcase" className="size-12 shrink-0 [html[data-zz-big]_&]:size-9" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-2 font-medium break-keep text-slate-300">직원을 구하시나요?</span>
        <span className="mt-0.5 block text-title-3 font-semibold break-keep text-white">사장님 모드로 바꾸기</span>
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

function Empty({ title, desc, action }: { title: string; desc: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <Briefcase className="size-12 text-slate-300" strokeWidth={1.6} aria-hidden />
      <p className="mt-4 text-body-1 font-semibold text-slate-700">{title}</p>
      <p className="mt-1 text-body-2 break-keep text-slate-500">{desc}</p>
      {action}
    </div>
  );
}

export function BossApp({ tab, cat, job }: { tab: string; cat?: string; job?: string }) {
  if (tab === "new") return <NewJob cat={cat} />;
  if (tab === "biz") return <BizCheck />;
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

/* ── 홈: 사업자 확인 → 직종 그림 고르고 공고 올리기 → 내 공고 요약 ── */
function BossHome() {
  const biz = useBiz();
  const jobs = useJobs();
  const applicants = useApplicants();
  const open = jobs.filter((j) => j.open);
  const fresh = applicants.filter((a) => a.status === "new").length;
  // 사업자 확인 전이면 공고 올리기 화면이 확인부터 띄우고, 확인 뒤 바로 공고 칸으로 이어진다
  const post = (c?: string) => `${BASE}?tab=new${c ? `&cat=${c}` : ""}`;
  return (
    <>
      <Head
        title="홈"
        right={
          <Link href="/zz-home/final/notifications" aria-label="알림" className="flex size-12 items-center justify-center text-slate-800">
            <Bell className="size-6" aria-hidden />
          </Link>
        }
      />
      <div className="space-y-4 px-5 pb-6">
        {biz ? (
          <div className="flex items-center gap-4 rounded-card bg-white p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ShieldCheck className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{biz.name}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">사업자 확인 완료 · {biz.no}</span>
            </span>
          </div>
        ) : (
          <Link href={`${BASE}?tab=biz`} className="flex items-center gap-4 rounded-card bg-white p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ShieldCheck className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold text-slate-900">사업자 확인하기</span>
              <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{"공고를 올리려면 사업자\u00a0확인이\u00a0필요해요"}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
          </Link>
        )}

        <section className="rounded-card bg-white p-5">
          <ul className="grid grid-cols-4 gap-x-2 gap-y-4">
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
          <p className="mt-7 text-center text-title-3 leading-[1.4] font-bold break-keep text-slate-900">
            공고 올리고
            <br />
            빠르게 직원을 구해 보세요
          </p>
          <Link href={post()} className="mt-5 flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            공고 올리기
          </Link>
        </section>

        <section className="rounded-card bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-title-3 font-semibold text-slate-900">내 공고</h2>
            {jobs.length > 0 && (
              <Link href={`${BASE}?tab=jobs`} className="flex items-center text-body-2 font-medium text-slate-600">
                전체 보기
                <ChevronRight className="size-5 text-slate-400" aria-hidden />
              </Link>
            )}
          </div>
          {jobs.length ? (
            <ul className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-baro-field py-3 text-center">
              {[
                { label: "게시 중", value: open.length, href: `${BASE}?tab=jobs` },
                { label: "지원자", value: applicants.length, href: `${BASE}?tab=applicants` },
                { label: "새 지원", value: fresh, href: `${BASE}?tab=applicants` },
              ].map((s) => (
                <li key={s.label}>
                  <Link href={s.href} className="block">
                    <span className={cn("block text-title-2 font-bold", s.label === "새 지원" && s.value ? "text-baro-blue" : "text-slate-900")}>{s.value}</span>
                    <span className="text-body-3 text-slate-600">{s.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body-2 break-keep text-slate-600">공고를 올리면 지원자 현황을 여기서 볼 수 있어요.</p>
          )}
        </section>
      </div>
    </>
  );
}

/* ── 공고 관리: 게시 중 / 마감 나눠 보기, 마감하기 · 다시 올리기 ── */
function JobsTab() {
  const jobs = useJobs();
  const applicants = useApplicants();
  const [show, setShow] = useState<"open" | "closed">("open");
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
      <div className="flex gap-2 px-5 pb-3">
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
        <ul className="space-y-3 px-5 pb-6">
          {list.map((j) => {
            const mine = applicants.filter((a) => a.jobId === j.id);
            const fresh = mine.filter((a) => a.status === "new").length;
            return (
              <li key={j.id} className="rounded-card bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-body-1 font-semibold break-keep text-slate-900">{j.title}</p>
                    <p className="mt-1 text-body-2 break-keep text-slate-600">
                      {catLabel(j.cat)} · {j.payType} {n(j.pay)}원
                    </p>
                    <p className="mt-0.5 text-body-2 text-slate-600">마감 {j.deadline}</p>
                  </div>
                  <Link href={`${BASE}?tab=applicants&job=${j.id}`} className="shrink-0 rounded-full bg-baro-blue-50 px-3 py-1.5 text-body-3 font-semibold text-baro-blue-600">
                    지원자 {mine.length}
                    {fresh > 0 && ` · 새 ${fresh}`}
                  </Link>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link href={`${BASE}?tab=applicants&job=${j.id}`} className="flex h-12 items-center justify-center rounded-xl border border-slate-300 text-body-2 font-semibold text-slate-800">
                    지원자 보기
                  </Link>
                  <button type="button" onClick={() => setOpen(j.id, !j.open)} className="h-12 rounded-xl border border-slate-300 text-body-2 font-semibold text-slate-800">
                    {j.open ? "마감하기" : "다시 올리기"}
                  </button>
                </div>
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

/* ── 지원자: 공고별로 모아 보고 상태를 정한다(사이트와 같은 열람 · 연락함 · 합격 · 불합격) ── */
function ApplicantsTab({ job }: { job?: string }) {
  const jobs = useJobs();
  const applicants = useApplicants();
  const [opened, setOpened] = useState<string | null>(null);
  const shown = jobs.filter((j) => (!job || j.id === job) && applicants.some((a) => a.jobId === j.id));
  const setStatus = (id: string, status: Status) => saveApplicants(applicants.map((a) => (a.id === id ? { ...a, status } : a)));
  return (
    <>
      <Head title="지원자" />
      {job && (
        <div className="px-5 pb-3">
          <Link href={`${BASE}?tab=applicants`} className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-4 text-body-2 font-medium text-slate-700">
            모든 공고 지원자 보기
          </Link>
        </div>
      )}
      {shown.length ? (
        <div className="space-y-4 px-5 pb-6">
          {shown.map((j) => (
            <section key={j.id} className="rounded-card bg-white p-5">
              <h2 className="text-body-1 font-semibold break-keep text-slate-900">{j.title}</h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {applicants
                  .filter((a) => a.jobId === j.id)
                  .map((a) => {
                    const open = opened === a.id;
                    return (
                      <li key={a.id} className="py-4">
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
                          <span className={cn("shrink-0 rounded-md px-2 py-1 text-body-3 font-semibold", STATUS[a.status].tone)}>{STATUS[a.status].label}</span>
                        </button>
                        {open && (
                          <div className="mt-3 rounded-xl bg-baro-field p-4">
                            <p className="text-body-2 break-keep text-slate-700">
                              희망 직종 {catLabel(j.cat)} · {a.career}
                            </p>
                            <div className="mt-3 grid grid-cols-3 gap-2">
                              {(["contacted", "hired", "rejected"] as const).map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  aria-pressed={a.status === s}
                                  onClick={() => setStatus(a.id, s)}
                                  className={cn("h-11 rounded-xl text-body-2 font-semibold", a.status === s ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-800")}
                                >
                                  {STATUS[s].label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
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
    </>
  );
}

/* ── 더보기: 구직자 모드로 바꾸기 · 사업장 · 인증 · 고객센터 ── */
function MoreTab() {
  const biz = useBiz();
  const jobs = useJobs();
  const applicants = useApplicants();
  const account = useAccount();
  return (
    <>
      <Head title="더보기" />
      <ModeBand to="seeker" />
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
          <ul className="py-2">
            <MoreRow href="/zz-home/final/my/help" icon={Headphones} title="고객센터" />
          </ul>
        </section>
      </div>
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

/* ── 사업자 확인: 사이트와 같은 세 칸. 시안은 번호 10자리면 확인 ── */
function BizCheck({ next }: { next?: string }) {
  const router = useRouter();
  const biz = useBiz();
  const [no, setNo] = useState("");
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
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
          <p className="mt-6 flex items-center gap-2 rounded-xl bg-baro-field px-4 py-3.5 text-body-1 font-semibold text-slate-900">
            <Check className="size-5 text-baro-blue" aria-hidden />
            {biz.name} · {biz.no} 확인 완료
          </p>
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
              write(BIZ_KEY, JSON.stringify({ name: name.trim(), no, owner: owner.trim() }));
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

const INPUT = "h-13 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none";
const AREA = "min-h-28 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none";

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
            className={cn("h-11 rounded-full px-4 text-body-2 font-semibold", value === o.id ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-700")}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const plain = (xs: string[]) => xs.map((x) => ({ id: x, label: x }));

/* ── 공고 올리기: 사이트 사장님 보드와 같은 항목. 사업자 확인 전이면 확인부터 ── */
function NewJob({ cat: start }: { cat?: string }) {
  const router = useRouter();
  const biz = useBiz();
  const jobs = useJobs();
  const applicants = useApplicants();
  const [f, setF] = useState({ title: "", cat: start ?? "", place: "", type: "시간제", payType: "시급", pay: "", days: "", hours: "", desc: "", deadline: "", contact: "", midlife: true, careerAny: false });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  if (!biz) return <BizCheck next={`${BASE}?tab=new${start ? `&cat=${start}` : ""}`} />;
  const ok = f.title.trim() && f.cat && f.place.trim() && Number(f.pay) > 0 && f.desc.trim() && f.deadline;
  const submit = () => {
    const id = `b${Date.now().toString(36)}`;
    const job: BossJob = { id, ...f, title: f.title.trim(), place: f.place.trim(), pay: Number(f.pay), contact: f.contact.trim(), open: true };
    saveJobs([job, ...jobs]);
    // 시안: 올리자마자 예시 지원자 둘(가짜 이름)이 붙어 지원자 화면을 볼 수 있게
    saveApplicants([
      { id: `${id}-1`, jobId: id, name: "김○○", age: 63, town: "영통구", career: `${catLabel(f.cat)} 경력 3년`, status: "new" },
      { id: `${id}-2`, jobId: id, name: "박○○", age: 58, town: "팔달구", career: "경력 없음", status: "new" },
      ...applicants,
    ]);
    router.replace(`${BASE}?tab=jobs`);
  };
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-white zz-tight">
      <header className="pt-[env(safe-area-inset-top)]">
        <BackButton fallback={BASE} />
      </header>
      <div className="flex-1 space-y-6 px-5 pb-6">
        <div>
          <h1 className="pt-2 text-title-1 font-bold tracking-[-0.02em] text-slate-900">새 공고 올리기</h1>
          <p className="mt-2 text-body-1 break-keep text-slate-600">{biz.name} 이름으로 올라가요.</p>
        </div>
        <Field label="제목">
          <input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="예: 주간 요양보호사 구해요" className={INPUT} />
        </Field>
        <Chips label="직종" options={CATS} value={f.cat} onChange={(v) => set("cat", v)} />
        <Field label="근무지">
          <input value={f.place} onChange={(e) => set("place", e.target.value)} placeholder="예: 수원시 영통구 매탄동" className={INPUT} />
        </Field>
        <Chips label="근무 형태" options={plain(["정규직", "시간제", "계약직", "일용직"])} value={f.type} onChange={(v) => set("type", v)} />
        <div>
          <Chips label="급여" options={plain(["시급", "일급", "월급"])} value={f.payType} onChange={(v) => set("payType", v)} />
          <input inputMode="numeric" value={f.pay} onChange={(e) => set("pay", e.target.value.replace(/\D/g, ""))} placeholder="숫자만, 원 단위 (예: 12000)" aria-label="급여 금액" className={cn(INPUT, "mt-3")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="근무 요일">
            <input value={f.days} onChange={(e) => set("days", e.target.value)} placeholder="예: 월~금" className={INPUT} />
          </Field>
          <Field label="근무 시간">
            <input value={f.hours} onChange={(e) => set("hours", e.target.value)} placeholder="예: 09:00~13:00" className={INPUT} />
          </Field>
        </div>
        <Field label="하는 일">
          <textarea value={f.desc} onChange={(e) => set("desc", e.target.value)} placeholder="어떤 일을 하는지 적어 주세요" className={AREA} />
        </Field>
        <fieldset>
          <legend className="mb-2 text-body-2 font-semibold text-slate-800">
            우대 사항 <span className="font-medium text-slate-500">(선택)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {([["midlife", "중장년 환영"], ["careerAny", "경력 무관"]] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="checkbox"
                aria-checked={f[k]}
                onClick={() => set(k, !f[k])}
                className={cn("flex h-11 items-center gap-1.5 rounded-full px-4 text-body-2 font-semibold", f[k] ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-700")}
              >
                {f[k] && <Check className="size-4" strokeWidth={3} aria-hidden />}
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="마감일">
          <input type="date" value={f.deadline} onChange={(e) => set("deadline", e.target.value)} className={INPUT} />
        </Field>
        <Field label="담당자 이름" optional>
          <input value={f.contact} onChange={(e) => set("contact", e.target.value)} className={INPUT} />
        </Field>
      </div>
      <div className="sticky bottom-0 bg-white px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button type="button" disabled={!ok} onClick={submit} className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
          공고 올리기
        </button>
      </div>
    </div>
  );
}
