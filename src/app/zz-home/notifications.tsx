"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Briefcase, CalendarCheck, ChevronRight, Clock, FileText, Headphones, HandCoins, Megaphone, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConsults } from "./consulting";
import type { Row } from "./data";
import { BackButton } from "./detail";
import { jobName, useWish, wishJobs } from "./onboarding";
import { usePointRequests } from "./points-use";
import { CHECK_IN, read, subscribe, useCheckedIn, write } from "./toast";

/*
  확정안 알림함(12/7). 홈 머리줄 종 · 마이 알림 칸 "받은 알림"에서 온다. 회원만.
  - 마이의 알림 스위치로 받기로 한 것들이 여기 쌓인다고 보고 그렸다: 새 공고(카카오톡 공고 알림), 출석 · 지원 소식(휴대폰 알림),
    교육 과정 소식(광고성 정보 - 마이에서 켰을 때만 보인다)
  - 새 공고 · 마감 알림은 맞춤 공고(실제 데이터)로, 상담 · 교육포인트 사용 신청 · 출석은 이 시안에서 한 일로 바뀐다. 나머지는 예시
  - 누르면 읽음(진한 점 · 굵은 제목이 빠진다). 읽은 것은 sessionStorage(zz-noti-read). 홈 종에는 안 읽은 게 있으면 점
*/
type Kind = "job" | "point" | "prep";
/** 종류별 그림 색(12/9): 공고 파랑 · 교육포인트 주황 · 취업 준비 초록 */
const TONE: Record<Kind, string> = { job: "bg-blue-50 text-baro-blue", point: "bg-amber-50 text-amber-600", prep: "bg-emerald-50 text-emerald-600" };
type Noti = { id: string; kind: Kind; icon: typeof Briefcase; title: string; body: string; time: string; day: "오늘" | "어제" | "이번 주"; href: string };

const READ_KEY = "zz-noti-read";
const ALERT_KEY = "zz-alerts";
const FILTERS: { id: Kind | "all"; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "job", label: "공고" },
  { id: "point", label: "교육포인트" },
  { id: "prep", label: "취업 준비" },
];
const n = (v: number) => v.toLocaleString("ko-KR");

function useReadIds() {
  const raw = useSyncExternalStore(subscribe, () => read(READ_KEY) ?? "", () => "");
  return useMemo(() => new Set(raw.split(",").filter(Boolean)), [raw]);
}
const markRead = (ids: string[]) => write(READ_KEY, [...new Set([...(read(READ_KEY) ?? "").split(",").filter(Boolean), ...ids])].join(","));

/** 알림 목록(새것이 위). all = 시안이 쓰는 공고(맞춤 · 동네). 희망 조건으로 거른 것 중 하루 안에 들어온 공고를 "새 공고"로 */
export function useNotis(all: Row[]): Noti[] {
  const wish = useWish();
  const checked = useCheckedIn();
  const consults = useConsults();
  const requests = usePointRequests();
  const newsOn = useSyncExternalStore(subscribe, () => Boolean(JSON.parse(read(ALERT_KEY) ?? "{}").news), () => false);
  return useMemo(() => {
    const rows = wishJobs(all, wish).rows;
    const fresh = rows.filter((r) => r.age <= 1);
    const jobs = fresh.length ? fresh : rows.slice(0, 5);
    const list: Noti[] = [];
    // 이 시안에서 한 일(방금)
    for (const c of requests)
      list.push({ id: `cp-${c.id}`, kind: "point", icon: Ticket, title: "교육포인트 사용을 신청했어요", body: `${n(c.amount)}P · 상담사가 확인한 뒤 연락드릴게요`, time: "방금", day: "오늘", href: "/zz-home/final/my/points" });
    for (const c of consults.filter((x) => x.status === "접수"))
      list.push({ id: `cs-${c.id}`, kind: "prep", icon: Headphones, title: "상담 신청을 받았어요", body: `${c.channel} · 담당 컨설턴트가 확인한 뒤 연락드릴게요`, time: "방금", day: "오늘", href: "/zz-home/final/my" });

    const first = jobs[0];
    if (first)
      list.push({
        id: "job-new",
        kind: "job",
        icon: Briefcase,
        title: `${wish.d} ${wish.c === "all" ? "" : `${jobName(wish.c)} `}새 공고 ${jobs.length}건`,
        body: jobs.length > 1 ? `${first.title} 외 ${jobs.length - 1}건` : first.title,
        time: "오전 10:00",
        day: "오늘",
        href: `/zz-home/final/jobs?${new URLSearchParams({ d: wish.d, c: wish.c, s: "rec" })}`,
      });
    list.push(
      checked
        ? { id: "attend", kind: "point", icon: CalendarCheck, title: `오늘 출석했어요 · ${n(CHECK_IN)}P`, body: `내일도 출석하면 ${n(CHECK_IN)}P를 또 받아요`, time: "오전 9:00", day: "오늘", href: "/zz-home/final/attendance" }
        : { id: "attend", kind: "point", icon: CalendarCheck, title: `오늘 출석하고 ${n(CHECK_IN)}P 받으세요`, body: "이번 주 7일 모두 출석하면 1,000P를 더 드려요", time: "오전 9:00", day: "오늘", href: "/zz-home/final/attendance" },
    );
    // 마감이 가장 가까운 맞춤 공고(7일 안)
    const soon = [...rows].filter((j) => j.left >= 0 && j.left <= 7).sort((a, b) => a.left - b.left)[0];
    if (soon)
      list.push({ id: "job-soon", kind: "job", icon: Clock, title: `${soon.left === 0 ? "오늘" : soon.left === 1 ? "내일" : `${soon.left}일 뒤`} 마감되는 공고가 있어요`, body: `${soon.company} · ${soon.title}`, time: "오전 8:00", day: "오늘", href: `/zz-home/final/jobs/${soon.id}` });
    list.push(
      { id: "support", kind: "prep", icon: HandCoins, title: "받을 수 있는 지원금이 있어요", body: "국민내일배움카드 · 직업훈련 수강료를 지원받아요", time: "어제 오후 2:00", day: "어제", href: "/zz-home/final/support/support-002" },
      { id: "resume", kind: "prep", icon: FileText, title: "이력서 첨삭을 받아 보세요", body: "지원하기 전에 이력서를 한 번 다듬어요", time: "어제 오전 11:00", day: "어제", href: "/zz-home/final/resume" },
    );
    if (newsOn)
      list.push({ id: "news", kind: "point", icon: Megaphone, title: "(광고) 자격증 발급비, 교육포인트로 내요", body: "모은 교육포인트를 1만 · 2만P씩 발급비에 쓸 수 있어요", time: "3일 전", day: "이번 주", href: "/zz-home/final/my/points/use" });
    list.push(
      { id: "bonus", kind: "point", icon: CalendarCheck, title: "7일 연속 출석 · 1,000P 받았어요", body: "지난주 7일을 모두 출석했어요", time: "5일 전", day: "이번 주", href: "/zz-home/final/my/points" },
      { id: "consult-done", kind: "prep", icon: Headphones, title: "상담이 끝났어요", body: "11.28 전화 상담 · 이력서 · 면접", time: "11.28", day: "이번 주", href: "/zz-home/final/my" },
    );
    return list;
  }, [all, wish, checked, consults, requests, newsOn]);
}

/** 홈 종의 안 읽은 알림 수 */
export function useUnreadCount(jobs: Row[]) {
  const notis = useNotis(jobs);
  const readIds = useReadIds();
  return notis.filter((x) => !readIds.has(x.id)).length;
}

export function Notifications({ jobs }: { jobs: Row[] }) {
  const notis = useNotis(jobs);
  const readIds = useReadIds();
  const [filter, setFilter] = useState<Kind | "all">("all");
  const shown = notis.filter((x) => filter === "all" || x.kind === filter);
  const unread = notis.filter((x) => !readIds.has(x.id));
  const days = (["오늘", "어제", "이번 주"] as const).map((d) => ({ d, rows: shown.filter((x) => x.day === d) })).filter((g) => g.rows.length);

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field zz-tight">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-2">
          <BackButton fallback="/zz-home/final" />
          <button type="button" disabled={!unread.length} onClick={() => markRead(unread.map((x) => x.id))} className="h-11 px-3 text-body-2 font-medium text-slate-700 disabled:text-slate-400">
            모두 읽음
          </button>
        </div>
        <div className="px-5 pb-3">
          <h1 className="text-title-1 font-bold tracking-[-0.02em] text-slate-900">
            알림{unread.length > 0 && <span className="ml-2 text-title-3 font-semibold text-slate-600">안 읽은 알림 {unread.length}개</span>}
          </h1>
          <div role="radiogroup" aria-label="알림 종류" className="mt-3 flex gap-2 overflow-x-auto">
            {FILTERS.map((f) => {
              const on = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setFilter(f.id)}
                  className={cn("h-10 shrink-0 rounded-full border px-4 text-body-2", on ? "border-slate-800 bg-slate-800 font-semibold text-white" : "border-slate-300 bg-white font-medium text-slate-800")}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <div className="space-y-4 px-5 pt-1 pb-10">
        {days.map(({ d, rows }) => (
          <section key={d} className="rounded-card bg-white">
            <h2 className="px-5 pt-4 text-body-2 font-semibold text-slate-600">{d}</h2>
            <ul className="divide-y divide-slate-100">
              {rows.map((x) => {
                const isNew = !readIds.has(x.id);
                return (
                  <li key={x.id}>
                    <Link href={x.href} onClick={() => markRead([x.id])} className="flex items-start gap-3.5 px-5 py-4">
                      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", TONE[x.kind])}>
                        <x.icon className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-body-1 break-keep", isNew ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>{x.title}</span>
                        <span className="mt-0.5 line-clamp-2 block text-body-2 break-keep text-slate-600">{x.body}</span>
                        <span className="mt-1 block text-body-3 text-slate-500">{x.time}</span>
                      </span>
                      {isNew && (
                        <span className="mt-2 size-2 shrink-0 rounded-full bg-slate-800">
                          <span className="sr-only">안 읽음</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!days.length && <p className="rounded-card bg-white px-5 py-10 text-center text-body-1 text-slate-600">이 종류의 알림이 없어요</p>}

        <Link href="/zz-home/final/my#alerts" className="flex h-14 items-center justify-between rounded-card bg-white px-5">
          <span className="text-body-1 font-semibold text-slate-900">받을 알림 고르기</span>
          <ChevronRight className="size-5 text-slate-400" aria-hidden />
        </Link>
        <p className="px-1 text-body-3 break-keep text-slate-500">새 공고 · 마감 알림은 내 희망 조건에 맞는 실제 공고예요. 나머지 알림은 예시예요.</p>
      </div>
    </div>
  );
}
