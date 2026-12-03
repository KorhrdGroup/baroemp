"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { JourneyChannel, JourneyLogin, JourneyMember, MemberJourney } from "@/services/member-journey.service";
import { C, fmt } from "./stats/ui/kit";

/*
  관리자 > 시각화 > 회원 여정. 2026-12-03 디자인 시안(MemberJourney) 기준.
  단계별 전환(막대를 누르면 그 단계에서 멈춘 회원만) → 가입 주차별 전환(줄을 누르면 그 주 가입자만) → 회원별 진행 목록.

  단계는 꼭 순서대로 일어나지 않는다(이력서 없이 공고 지원 등). 그래서
  - "가장 멀리 간 단계(far)"로 줄을 세우고, 그 단계까지 왔거나 더 간 사람을 "도달"로 센다(뒤로 갈수록 줄어드는 누적 수).
  - 건너뛴 단계는 목록에서 주황 테두리 점으로 따로 보여 준다.
  날짜 계산은 서버가 데이터를 만든 시각(generatedAt) 기준이다 - 서버 · 브라우저 시계가 달라도 화면이 같게.
*/

const STAGES = ["가입", "진단", "이력서", "지원", "상담"] as const;
const LAST = STAGES.length - 1;
const STALE_DAYS = 14;
const PAGE_SIZE = 20;
const WEEKS = 8;
const DAY = 86_400_000;
const KST = 9 * 3_600_000;

const CHANNEL_LABEL: Record<JourneyChannel, string> = { web: "웹", app_ios: "아이폰", app_android: "안드로이드" };
const LOGIN_LABEL: Record<JourneyLogin, string> = { kakao: "카카오", naver: "네이버", apple: "애플", email: "이메일" };

type Seg = "all" | JourneyChannel | "new";
type View = "all" | "action" | "new";
type Sort = "action" | "progress" | "recent";

interface Row {
  id: string;
  name: string;
  src: string;
  device: string;
  channel: JourneyChannel;
  joinedDays: number;
  idleDays: number;
  set: Set<number>;
  far: number;
}

/** 한국 날짜 기준 일 번호 */
const kstDay = (iso: string) => Math.floor((Date.parse(iso) + KST) / DAY);

function toRow(m: JourneyMember, today: number): Row {
  const set = new Set([0]);
  if (m.did.assessed) set.add(1);
  if (m.did.resume) set.add(2);
  if (m.did.applied) set.add(3);
  if (m.did.consulted) set.add(4);
  const joinedDays = Math.max(0, today - kstDay(m.joinedAt));
  return {
    id: m.id,
    name: m.name,
    src: LOGIN_LABEL[m.login],
    device: CHANNEL_LABEL[m.channel],
    channel: m.channel,
    joinedDays,
    // 활동 기록이 없으면 가입한 날을 마지막 활동으로 본다.
    idleDays: m.lastActiveAt ? Math.max(0, today - kstDay(m.lastActiveAt)) : joinedDays,
    set,
    far: Math.max(...set),
  };
}

/** today 에서 daysAgo 일 전 → "12. 03.", withYear 이고 올해가 아니면 "25. 12. 03." */
function dateLabel(today: number, daysAgo: number, withYear = false): string {
  const d = new Date((today - daysAgo) * DAY);
  const md = `${String(d.getUTCMonth() + 1).padStart(2, "0")}. ${String(d.getUTCDate()).padStart(2, "0")}.`;
  const thisYear = new Date(today * DAY).getUTCFullYear();
  return withYear && d.getUTCFullYear() !== thisYear ? `${String(d.getUTCFullYear()).slice(2)}. ${md}` : md;
}

const ROW_COLS = "140px repeat(5,64px) minmax(80px,1fr) 80px 70px 90px 72px";
const COHORT_COLS = "150px 70px repeat(4,minmax(80px,1fr))";

const pill = (on: boolean) =>
  on ? "border-[#2563EB] bg-[#EEF4FF] font-semibold text-[#2563EB]" : "border-[#E5E8EB] bg-white text-[#4E5968] hover:bg-[#F7F8FA]";

export function MemberJourneyView({ data }: { data: MemberJourney }) {
  const [seg, setSeg] = useState<Seg>("all");
  const [stage, setStage] = useState<number | null>(null);
  const [cohort, setCohort] = useState<number | null>(null);
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("action");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);

  const today = kstDay(data.generatedAt);
  const all = useMemo(() => data.members.map((m) => toRow(m, today)), [data.members, today]);

  const segDefs: [Seg, string, (m: Row) => boolean][] = [
    ["all", "전체", () => true],
    ["web", "웹", (m) => m.channel === "web"],
    ["app_ios", "아이폰", (m) => m.channel === "app_ios"],
    ["app_android", "안드로이드", (m) => m.channel === "app_android"],
    ["new", "최근 7일 가입", (m) => m.joinedDays < 7],
  ];
  const base = all.filter(segDefs.find((s) => s[0] === seg)![2]);

  /* 단계별 전환: reached = 그 단계까지 왔거나 더 간 사람, stopped = 거기서 멈춘 사람 */
  const reached = STAGES.map((_, i) => base.filter((m) => m.far >= i).length);
  const stopped = STAGES.map((_, i) => base.filter((m) => m.far === i).length);
  const total = reached[0] || 1;
  let worst = -1;
  for (let i = 0; i < LAST; i++) if (stopped[i] > 0 && (worst < 0 || stopped[i] > stopped[worst])) worst = i;

  /* 가입 주차별 전환(최근 7일씩 끊어서) */
  const cohorts = Array.from({ length: WEEKS }, (_, w) => {
    const ms = base.filter((m) => Math.floor(m.joinedDays / 7) === w);
    const start = dateLabel(today, w * 7 + 6);
    const end = dateLabel(today, w * 7);
    return {
      label: w === 0 ? `최근 7일 (${start}~)` : `${start} – ${end}`,
      size: ms.length,
      rates: [1, 2, 3, 4].map((i) => (ms.length ? ms.filter((m) => m.far >= i).length / ms.length : null)),
    };
  });

  /* 회원 목록 */
  const isAction = (m: Row) => m.far < LAST && m.idleDays >= STALE_DAYS;
  const views: [View, string, (m: Row) => boolean][] = [
    ["all", "전체", () => true],
    ["action", `조치 필요 (${STALE_DAYS}일+ 멈춤)`, isAction],
    ["new", "최근 7일 가입", (m) => m.joinedDays < 7],
  ];
  const scoped = base.filter(
    (m) => (stage == null || m.far === stage) && (cohort == null || Math.floor(m.joinedDays / 7) === cohort),
  );
  const sorters: Record<Sort, (a: Row, b: Row) => number> = {
    action: (a, b) => Number(a.far === LAST) - Number(b.far === LAST) || b.idleDays - a.idleDays,
    progress: (a, b) => b.far - a.far || a.idleDays - b.idleDays,
    recent: (a, b) => a.idleDays - b.idleDays,
  };
  const needle = q.trim().toLowerCase();
  // 보기 탭 숫자와 목록 수가 맞도록 검색은 먼저 건다.
  const searched = needle ? scoped.filter((m) => m.name.toLowerCase().includes(needle)) : scoped;
  const list = searched.filter(views.find((v) => v[0] === view)![2]).sort(sorters[sort]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const pg = Math.min(page, pages - 1);
  const rows = list.slice(pg * PAGE_SIZE, (pg + 1) * PAGE_SIZE);

  const filters: { label: string; clear: () => void }[] = [];
  if (stage != null) filters.push({ label: stage === LAST ? "상담까지 온 회원" : `${STAGES[stage]}에서 멈춤`, clear: () => (setStage(null), setPage(0)) });
  if (cohort != null) filters.push({ label: `${cohorts[cohort].label} 가입`, clear: () => (setCohort(null), setPage(0)) });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {segDefs.map(([k, label, fn]) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === seg}
              onClick={() => {
                setSeg(k);
                setStage(null);
                setCohort(null);
                setPage(0);
              }}
              className={cn("flex items-center gap-1.5 rounded-[10px] border px-3.5 py-[7px] text-sm", pill(k === seg))}
            >
              {label}
              <span className="font-normal tabular-nums opacity-60">{fmt(all.filter(fn).length)}</span>
            </button>
          ))}
        </div>
        <span className="text-xs text-[#8B95A1]">관리자 계정 제외 · 탈퇴 누적 {fmt(data.withdrawnCount)}건</span>
      </div>

      {/* 단계별 전환 */}
      <section className="rounded-2xl border border-[#ECEEF1] bg-white p-6">
        <div className="mb-[18px] flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-bold">단계별 전환</h2>
            <span className="text-xs text-[#8B95A1]">그 단계까지 왔거나 더 간 회원 · 단계를 건너뛰고 더 간 회원도 지난 것으로 셈</span>
          </div>
          <span className="text-xs text-[#8B95A1]">칸을 누르면 그 단계에서 멈춘 회원만 보여요</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {STAGES.map((label, i) => {
            const on = stage === i;
            const last = i === LAST;
            const ratio = i > 0 && reached[i - 1] ? reached[i] / reached[i - 1] : 1;
            const hasStop = !last && stopped[i] > 0;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                aria-label={`${label} 도달 ${reached[i]}명 · ${last ? "상담까지 온 회원" : `${label}에서 멈춘 회원`}만 목록에 보기`}
                onClick={() => {
                  setStage(on ? null : i);
                  // "조치 필요"는 상담까지 온 사람을 빼므로, 카드 숫자와 목록 수가 맞게 보기를 전체로 돌린다.
                  setView("all");
                  setPage(0);
                }}
                className={cn(
                  "flex min-w-0 flex-col gap-2.5 rounded-xl border p-3.5 text-left",
                  on ? "border-[#2563EB] bg-[#F5F8FF]" : "border-[#ECEEF1] bg-white hover:border-[#D1D6DB]",
                )}
              >
                <span className="flex items-center justify-between gap-1.5">
                  <span className="text-[13px] font-semibold text-[#4E5968]">{label}</span>
                  <span
                    className="text-xs font-semibold tabular-nums"
                    style={{ color: i > 0 && reached[i - 1] && ratio < 0.35 ? "#D6453D" : C.faint }}
                    title={i > 0 ? `앞 단계(${STAGES[i - 1]}) 대비` : undefined}
                  >
                    {i === 0 ? "" : reached[i - 1] ? `${Math.round(ratio * 100)}%` : "—"}
                  </span>
                </span>
                <span className="block text-[clamp(20px,2.2vw,28px)] font-extrabold tracking-tight whitespace-nowrap tabular-nums">
                  {fmt(reached[i])}
                  <span className="ml-0.5 text-sm font-medium text-[#8B95A1]">명</span>
                </span>
                <span className="block h-2 overflow-hidden rounded bg-[#F0F2F5]">
                  <span
                    className="block h-full rounded"
                    style={{ width: `${Math.round((reached[i] / total) * 100)}%`, background: reached[i] ? C.blue : "#E5E8EB" }}
                  />
                </span>
                <span
                  className="block truncate text-xs"
                  style={{ color: hasStop ? "#C76A06" : C.faint, fontWeight: hasStop ? 600 : 400 }}
                >
                  {last ? (reached[i] ? "여정 완료" : "아직 없어요") : hasStop ? `여기서 멈춤 ${fmt(stopped[i])}명` : "멈춘 회원 없음"}
                </span>
              </button>
            );
          })}
        </div>
        {worst >= 0 && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-[#FFF5E8] px-4 py-3 text-sm text-[#8A4B00]">
            <span className="min-w-0 flex-1 break-keep">
              <b>{fmt(stopped[worst])}명</b>이 {STAGES[worst]} 후 {STAGES[worst + 1]}(으)로 넘어가지 않았어요 — 단계 중 가장 많아요
            </span>
            <button
              type="button"
              onClick={() => {
                setStage(worst);
                setCohort(null);
                setQ("");
                setView("all");
                setPage(0);
              }}
              className="rounded-lg bg-white px-3 py-[7px] text-[13px] font-semibold text-[#C76A06]"
            >
              이 회원들 보기
            </button>
          </div>
        )}
      </section>

      {/* 가입 주차별 전환 */}
      <section className="rounded-2xl border border-[#ECEEF1] bg-white p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-base font-bold">가입 주차별 전환</h2>
          <span className="text-xs text-[#8B95A1]">칸 = 그 주 가입자 중 그 단계까지 온 비율 · 줄을 누르면 그 주 가입자만 보여요</span>
        </div>
        <div className="overflow-x-auto">
          <div className="flex min-w-[640px] flex-col gap-1">
            <div className="grid gap-1 pb-1 text-xs text-[#8B95A1]" style={{ gridTemplateColumns: COHORT_COLS }}>
              <span>가입 주차</span>
              <span className="pr-2 text-right">가입</span>
              {STAGES.slice(1).map((s) => (
                <span key={s} className="text-center">
                  {s}
                </span>
              ))}
            </div>
            {cohorts.map((k, w) => {
              const on = cohort === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setCohort(on ? null : w);
                    setPage(0);
                  }}
                  aria-pressed={on}
                  className={cn(
                    "grid items-center gap-1 rounded-lg text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#93B4F5]",
                    on && "outline-2 outline-[#2563EB] focus-visible:outline-offset-4",
                  )}
                  style={{ gridTemplateColumns: COHORT_COLS }}
                >
                  <span className={cn("text-[13px] text-[#4E5968]", on && "font-bold")}>{k.label}</span>
                  <span className="pr-2 text-right text-[13px] tabular-nums">{fmt(k.size)}</span>
                  {k.rates.map((rate, i) =>
                    rate == null ? (
                      <span key={i} className="flex h-[34px] items-center justify-center rounded-md bg-[#F7F8FA] text-[13px] text-[#B0B8C1]">
                        —
                      </span>
                    ) : (
                      <span
                        key={i}
                        className="flex h-[34px] items-center justify-center rounded-md text-[13px] font-semibold tabular-nums"
                        style={{
                          background: `rgba(37,99,235,${(0.05 + Math.min(1, rate / 0.45) * 0.85).toFixed(2)})`,
                          color: rate / 0.45 > 0.5 ? "#fff" : "#1D4ED8",
                        }}
                      >
                        {Math.round(rate * 100)}%
                      </span>
                    ),
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 회원별 진행 */}
      <section className="overflow-hidden rounded-2xl border border-[#ECEEF1] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-[18px] pb-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold">회원별 진행</h2>
            <span className="text-[13px] text-[#8B95A1] tabular-nums">{fmt(list.length)}명</span>
            {filters.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={f.clear}
                className="rounded-full bg-[#EEF4FF] px-2.5 py-[5px] text-xs font-semibold text-[#2563EB]"
              >
                {f.label} ×
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder="이름 검색"
              aria-label="이름 검색"
              className="w-40 rounded-lg border border-[#E5E8EB] px-3 py-2 text-[13px] outline-none focus:border-[#2563EB]"
            />
            <div className="flex gap-0.5 rounded-[9px] bg-[#F0F2F5] p-[3px]">
              {(
                [
                  ["action", "오래 멈춘순"],
                  ["progress", "진행순"],
                  ["recent", "최근 활동순"],
                ] as [Sort, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setSort(k);
                    setPage(0);
                  }}
                  className={cn(
                    "rounded-[7px] px-3 py-1.5 text-xs",
                    k === sort ? "bg-white font-semibold text-[#191F28]" : "text-[#8B95A1]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 px-6 pb-3.5">
          {views.map(([k, label, fn]) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === view}
              onClick={() => {
                setView(k);
                setPage(0);
              }}
              className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px]", pill(k === view))}
            >
              {label}
              <span className="tabular-nums opacity-70">{fmt(searched.filter(fn).length)}</span>
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[900px]">
            <div
              className="grid items-center border-y border-[#F0F2F5] bg-[#FAFBFC] px-6 py-2.5 text-xs text-[#8B95A1]"
              style={{ gridTemplateColumns: ROW_COLS }}
            >
              <span>회원</span>
              {STAGES.map((s) => (
                <span key={s} className="text-center">
                  {s}
                </span>
              ))}
              <span className="pl-4">가입 방법</span>
              <span>기기</span>
              <span>가입일</span>
              <span>마지막 활동</span>
              <span />
            </div>

            {rows.map((m) => {
              const stale = isAction(m);
              return (
                <div
                  key={m.id}
                  className="grid h-11 items-center border-b border-[#F4F5F7] px-6 text-sm"
                  style={{ gridTemplateColumns: ROW_COLS }}
                >
                  <Link href={`/admin/users/${m.id}`} className="truncate pr-2 font-semibold hover:text-[#2563EB]" title={m.name}>
                    {m.name}
                  </Link>
                  {STAGES.map((st, i) => {
                    const done = m.set.has(i);
                    const skipped = !done && i < m.far;
                    return (
                      <span
                        key={st}
                        title={`${st} · ${done ? "완료" : skipped ? "건너뜀" : "아직"}`}
                        className="relative flex h-full items-center justify-center"
                      >
                        <span
                          className="absolute top-1/2 right-1/2 left-0 -mt-px h-0.5"
                          style={{ background: i > 0 && i <= m.far ? "#BCD3FF" : "transparent" }}
                        />
                        <span
                          className="absolute top-1/2 right-0 left-1/2 -mt-px h-0.5"
                          style={{ background: i < m.far ? "#BCD3FF" : "transparent" }}
                        />
                        <span
                          className="relative size-3 rounded-full"
                          style={{
                            background: done ? C.blue : "#fff",
                            border: `2px solid ${done ? C.blue : skipped ? "#F0A040" : "#D1D6DB"}`,
                          }}
                        />
                      </span>
                    );
                  })}
                  <span className="pl-4">
                    <span className="rounded-md bg-[#F2F4F6] px-2 py-1 text-xs text-[#4E5968]">{m.src}</span>
                  </span>
                  <span className="text-[13px] text-[#6B7684]">{m.device}</span>
                  <span className="text-[13px] text-[#6B7684] tabular-nums">{dateLabel(today, m.joinedDays, true)}</span>
                  <span
                    className="text-[13px] tabular-nums"
                    style={{ color: stale ? "#C76A06" : C.muted, fontWeight: stale ? 600 : 400 }}
                  >
                    {m.idleDays === 0 ? "오늘" : `${fmt(m.idleDays)}일 전`}
                  </span>
                  <span className="text-right">
                    <Link
                      href={`/admin/users/${m.id}`}
                      className="rounded-[7px] border border-[#D6E2FF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-[#EEF4FF]"
                    >
                      상세
                    </Link>
                  </span>
                </div>
              );
            })}

            {rows.length === 0 && <div className="px-6 py-10 text-center text-sm text-[#8B95A1]">해당하는 회원이 없어요</div>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F0F2F5] px-6 py-3">
          <div className="flex flex-wrap gap-4 text-xs text-[#8B95A1]">
            <LegendDot style={{ background: C.blue }} label="완료" />
            <LegendDot style={{ border: "2px solid #F0A040", background: "#fff" }} label="건너뜀" />
            <LegendDot style={{ border: "2px solid #D1D6DB", background: "#fff" }} label="아직" />
            <span className="flex items-center gap-1.5">
              <span className="font-semibold text-[#C76A06]">{STALE_DAYS}일+</span>오래 멈춘 회원(상담 전)
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-[#4E5968]">
            <span className="mr-1.5 tabular-nums">
              {list.length
                ? `${fmt(pg * PAGE_SIZE + 1)}–${fmt(Math.min(list.length, (pg + 1) * PAGE_SIZE))} / ${fmt(list.length)}`
                : "0"}
            </span>
            <PageBtn disabled={pg === 0} onClick={() => setPage(pg - 1)}>
              이전
            </PageBtn>
            <PageBtn disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>
              다음
            </PageBtn>
          </div>
        </div>
      </section>
    </div>
  );
}

function LegendDot({ style, label }: { style: React.CSSProperties; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-full" style={style} />
      {label}
    </span>
  );
}

function PageBtn({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-[7px] border border-[#E5E8EB] bg-white px-2.5 py-1.5",
        disabled ? "cursor-default text-[#C5CBD3]" : "text-[#191F28] hover:bg-[#F7F8FA]",
      )}
    >
      {children}
    </button>
  );
}
