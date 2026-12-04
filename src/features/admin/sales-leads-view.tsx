"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/utils/phone";
import { useRowOpen } from "./use-row-open";

/*
  관리자 > 영업 리드. 2026-12-03 디자인 시안(SalesLeadsPage) 기준.
  등급 탭 · 이름/연락처 검색 · 같은 번호 중복 표시. 줄을 누르면 회원 상세로 간다
  2026-12-04 이사님 요청:
   - 2번 "상담 리드" 탭을 맨 앞에. 회원이 직접 낸 상담 신청 중 처리 중인 것.
     아직 아무도 연락 안 한 새 신청 먼저, 그 안에서 신청한 지 오래된 순.
   - 3번 마케팅 미동의 회원은 등급 탭(전체 · 1순위 · 2순위 · 일반 · 지원금 진단 전)에서 빼고 "마케팅 미동의" 탭에 따로.
     앱 안에서 마케팅 동의를 받아 낼 대상이다. 단, 직접 상담 신청했으면 미동의 탭이 아니라 상담 리드에 보인다
     (엑셀도 같은 기준: 상담 신청자는 "영업 리드" 시트, 나머지 미동의는 "마케팅 미동의" 시트).
  (글자를 끌어 고르는 중이면 이동하지 않고, Cmd/Ctrl · 휠 클릭은 새 탭).
  자료는 서버(sales-leads.service)가 만든 것에서 화면에 쓰는 칸만 받는다.
  영업 태그 · 가입일은 화면에선 뺐고 엑셀에 담긴다.
*/

export interface LeadItem {
  userId: string;
  name: string;
  phone?: string;
  /** 같은 번호로 가입한 회원이 더 있는지(서버가 거르기 전 전체 명단으로 계산) */
  dupPhone: boolean;
  priority: 1 | 2 | 3;
  ageLabel?: string;
  regionLabel?: string;
  employmentLabel?: string;
  jobName?: string;
  jobScore?: number;
  proposedCourse?: string;
  salesAngle?: string;
  insurance?: "yes" | "no" | "unknown";
  incomeBand?: "low" | "middle" | "high" | "unknown";
  trainingWillingness?: number;
  marketingConsent: boolean;
  /** 등급 근거(짧은 말 여러 개) */
  reasons: string[];
  /** 권할 상품(관리자 > 권할 상품에서 등록, 이사님 요청 1번) */
  product?: { name: string; line: string; reason: string; cautions: string[] };
  /** 교육 의향 때문에 상품을 안 권한 경우 그 까닭 */
  productNote?: string;
  jobOnly?: boolean;
  /** 보유 자격(5번) */
  held: string[];
  /** 처리 중인 상담 신청 중 가장 오래된 것 */
  consult?: { requestedAt: string; isNew: boolean; statusLabel: string; topic: string; days: number };
}

type Tab = "consult" | "all" | "p1" | "p2" | "gen" | "todo" | "noconsent";

const GRADE: Record<1 | 2 | 3, { label: string; cls: string }> = {
  1: { label: "1순위", cls: "bg-[#FDECEC] text-[#D93036]" },
  2: { label: "2순위", cls: "bg-[#FFF1E3] text-[#C2560C]" },
  3: { label: "일반", cls: "bg-[#F1F2F4] text-[#8A909A]" },
};

/** 지원금 진단의 고용보험 문항 답이 없으면 "지원금 진단 전"으로 본다. */
const diagnosed = (l: LeadItem) => !!l.insurance;

/** 등급 탭에는 마케팅 수신에 동의한 회원만 보인다(연락해도 되는 사람). */
const ok = (l: LeadItem) => l.marketingConsent;

const TABS: { key: Tab; label: string; test: (l: LeadItem) => boolean }[] = [
  { key: "consult", label: "상담 리드", test: (l) => !!l.consult },
  { key: "all", label: "전체", test: ok },
  { key: "p1", label: "1순위", test: (l) => ok(l) && l.priority === 1 },
  { key: "p2", label: "2순위", test: (l) => ok(l) && l.priority === 2 },
  { key: "gen", label: "일반", test: (l) => ok(l) && l.priority === 3 },
  { key: "todo", label: "지원금 진단 전", test: (l) => ok(l) && !diagnosed(l) },
  { key: "noconsent", label: "마케팅 미동의", test: (l) => !l.marketingConsent && !l.consult },
];

/** "3일 기다림"(아직 아무도 연락 안 한 새 신청) · "3일 전 신청"(연락함 · 일정 잡음) */
function consultAge(c: NonNullable<LeadItem["consult"]>): string {
  if (c.days === 0) return "오늘 신청";
  return c.isNew ? `${c.days}일 기다림` : `${c.days}일 전 신청`;
}

const INSURANCE = { yes: "있음", no: "없음", unknown: "모름" } as const;
const INCOME = { low: "낮음", middle: "보통", high: "높음", unknown: "모름" } as const;

// 이름 바로 옆에 "권할 상품 + 이유"(이사님 요청 1번). 고용보험 · 소득 · 훈련의향은 뒤쪽으로(국비 과정 조건이라 지우지 않음).
const COLS = "grid-cols-[64px_150px_minmax(260px,1fr)_160px_140px_116px_110px_76px_56px_92px_52px]";
const digits = (s: string) => s.replace(/[^0-9]/g, "");
const Empty = () => <span className="text-[#C4C8CF]">—</span>;

function TrainingDots({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-[3px]">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} aria-hidden className={cn("size-2 rounded-full", i <= value ? "bg-[#1F5EFF]" : "bg-[#E2E5EA]")} />
      ))}
      <span className="ml-1 text-xs text-[#6B7280]">{value}점</span>
    </span>
  );
}

export function SalesLeadsView({
  leads,
  courseFilter,
  loadFailed,
}: {
  leads: LeadItem[];
  /** 통계 > 영업의 "명단 →"에서 왔을 때 그 자격 이름 */
  courseFilter?: string;
  /** 명단을 못 불러왔으면 "0명" · "리드 없음"으로 읽히지 않게 문구를 바꾼다 */
  loadFailed: boolean;
}) {
  const rowOpen = useRowOpen();
  // 처리할 상담 신청이 있으면 상담 리드 탭부터 연다.
  const [tab, setTab] = useState<Tab>(() => (leads.some((l) => !!l.consult) ? "consult" : "all"));
  const [q, setQ] = useState("");

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, leads.filter(t.test).length])), [leads]);
  // 연락 가능 = 마케팅 동의 또는 직접 상담 신청(엑셀 "영업 리드" 시트 · 통계 > 영업 기회와 같은 기준)
  const contactable = useMemo(() => leads.filter((l) => l.marketingConsent || !!l.consult).length, [leads]);

  // 등급 순 → 같은 등급이면 지원금 진단 끝낸 회원 먼저(바로 상담할 정보가 있는 쪽). 나머지는 서버 순서 유지.
  // 상담 리드 탭은 아직 아무도 연락 안 한 새 신청 먼저, 그 안에서 신청한 지 오래된 순(오래 기다린 사람부터).
  const sorted = useMemo(
    () =>
      tab === "consult"
        ? [...leads].sort(
            (a, b) =>
              Number(b.consult?.isNew ?? false) - Number(a.consult?.isNew ?? false) ||
              (a.consult?.requestedAt ?? "").localeCompare(b.consult?.requestedAt ?? ""),
          )
        : [...leads].sort((a, b) => a.priority - b.priority || Number(diagnosed(b)) - Number(diagnosed(a))),
    [leads, tab],
  );

  const term = q.trim().toLowerCase();
  const termDigits = digits(term);
  const test = TABS.find((t) => t.key === tab)!.test;
  const rows = sorted.filter(
    (l) =>
      test(l) &&
      (!term || l.name.toLowerCase().includes(term) || (!!termDigits && !!l.phone && digits(l.phone).includes(termDigits))),
  );

  const emptyText = loadFailed
    ? "명단을 불러오지 못해 비어 보입니다. 잠시 뒤 새로고침해 주세요."
    : term
      ? "검색 결과가 없습니다"
      : leads.length === 0
        ? "아직 리드가 없습니다. 회원이 진단을 마치면 여기에 쌓입니다."
        : tab === "consult"
          ? "처리할 상담 신청이 없습니다"
          : "해당하는 리드가 없습니다";

  return (
    <div className="flex flex-col gap-5 text-[#191C22]">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">영업 리드</h1>
          <div className="flex flex-wrap gap-4 text-[13px] text-[#6B7280]">
            <span>
              <b className="font-semibold text-[#E5484D]">1순위</b> 필수 자격 없음 + (교육 의향 높음 · 상담 신청 · 찜/지원 클릭/과정 조회 중 2가지 · 짧은 교육 가능 + 그중 1가지)
              <span className="text-[#9AA1AD]"> · 교육 의향 “없음”이라고 답했으면 1순위 아님</span>
            </span>
            <span>
              <b className="font-semibold text-[#D9730D]">2순위</b> 고용보험 없음 + 소득 낮음, 또는 자격 없음 + 관심, 또는 직접 움직임
            </span>
            <span className="text-[#9AA1AD]">지원금 진단을 안 했어도 직업진단 · 행동으로 등급을 매겨요 · 마케팅 미동의 회원은 따로 모았어요</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {courseFilter && <span className="text-xs text-[#9AA1AD]">엑셀에는 전체 명단이 담겨요</span>}
          {/* 영업단 전달용 한 파일(목록 + 요약 시트 · 영업 태그 · 가입일 포함). 화면 거르기와 상관없이 전체가 담긴다. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 파일 내려받기(API)라 화면 이동이 아님 */}
          <a
            href="/api/admin/export/leads"
            className="flex h-10 items-center rounded-lg bg-[#1F5EFF] px-[18px] text-sm font-semibold text-white hover:bg-[#1A4FD6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5EFF]"
          >
            엑셀로 내보내기
          </a>
        </div>
      </header>

      {courseFilter && (
        <p className="flex items-center gap-2 text-[13px] text-[#4B5260]">
          <span className="rounded-md bg-[#EEF2FF] px-2 py-1 font-semibold text-[#1F5EFF]">
            {courseFilter} 없는 회원만 보는 중
            {loadFailed ? "" : ` · 연락 가능 ${contactable.toLocaleString("ko-KR")}명`}
            {!loadFailed && counts.noconsent > 0 ? ` (마케팅 미동의 ${counts.noconsent.toLocaleString("ko-KR")}명 따로)` : ""}
          </span>
          <Link href="/admin/sales-leads" className="text-[#6B7280] hover:text-[#191C22]">
            전체 보기 ✕
          </Link>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-1 rounded-[10px] bg-[#EEF0F3] p-1" role="group" aria-label="등급으로 거르기">
          {TABS.map((t) => {
            const on = t.key === tab;
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={on}
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex gap-1.5 rounded-[7px] px-3.5 py-[7px] text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-[#1F5EFF]",
                  on ? "bg-white text-[#191C22] shadow-[0_1px_2px_rgba(0,0,0,.08)]" : "text-[#6B7280] hover:text-[#191C22]",
                )}
              >
                {t.label}
                {!loadFailed && <span className="text-[#9AA1AD] tabular-nums">{counts[t.key].toLocaleString("ko-KR")}</span>}
              </button>
            );
          })}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="이름, 연락처 검색"
          aria-label="이름 또는 연락처로 찾기"
          className="h-9 w-[260px] rounded-lg border border-[#E2E5EA] bg-white px-3 text-[13px] outline-none focus:border-[#1F5EFF]"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E6E8EC] bg-white">
        <div className="min-w-[1420px]">
          <div
            className={cn(
              "grid h-10 items-center gap-x-3 border-b border-[#ECEEF1] bg-[#F6F7F9] px-5 text-xs font-semibold text-[#6B7280]",
              COLS,
            )}
          >
            <span>등급</span>
            <span>이름 · 연락처</span>
            <span>권할 상품 · 이유</span>
            <span>추천 직업</span>
            <span>보유 자격</span>
            <span>연령 · 지역</span>
            <span>취업상태</span>
            <span>고용보험</span>
            <span>소득</span>
            <span>훈련의향</span>
            <span className="text-center">마케팅</span>
          </div>
          {rows.map((l) => {
            const g = GRADE[l.priority];
            const ar = [l.ageLabel, l.regionLabel].filter(Boolean).join(" · ");
            return (
              <div
                key={l.userId}
                {...rowOpen(`/admin/users/${l.userId}`)}
                className={cn(
                  "grid min-h-[60px] cursor-pointer items-center gap-x-3 border-b border-[#F0F1F4] px-5 py-2 text-[13.5px] text-[#2B2F36] last:border-b-0 hover:bg-[#F5F8FF] focus-visible:bg-[#F5F8FF] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1F5EFF]",
                  COLS,
                )}
              >
                <span
                  title={l.reasons.length ? `근거: ${l.reasons.join(" · ")}` : undefined}
                  className={cn("justify-self-start rounded-md px-2 py-[3px] text-xs font-semibold whitespace-nowrap", g.cls)}
                >
                  {g.label}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 font-semibold text-[#191C22]">
                    <span className="truncate">{l.name}</span>
                    {l.dupPhone && (
                      <span
                        title="같은 번호로 가입한 회원이 더 있어요"
                        className="flex-none rounded bg-[#FFF1E6] px-[5px] py-px text-[10.5px] font-semibold text-[#C2410C]"
                      >
                        중복
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-[#6B7280] tabular-nums">{l.phone ? formatPhone(l.phone) : "번호 없음"}</span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  {l.consult && (
                    <span
                      title={l.consult.topic}
                      className="self-start rounded bg-[#E8F7EF] px-1.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap text-[#1A7F4B]"
                    >
                      상담 {l.consult.statusLabel} · {consultAge(l.consult)}
                    </span>
                  )}
                  {l.product ? (
                    <>
                      <span title={l.product.line} className="truncate">
                        <b className="font-semibold text-[#1F5EFF]">{l.product.name}</b>
                        <span className="text-[12.5px] text-[#4B5260]"> · {l.product.reason}</span>
                      </span>
                      {l.product.cautions.length > 0 && (
                        <span className="truncate text-[11.5px] text-[#C2560C]">{l.product.cautions.join(" · ")}</span>
                      )}
                    </>
                  ) : (
                    <>
                      {l.productNote && <span className="truncate text-[12px] font-semibold text-[#C2560C]">{l.productNote}</span>}
                      {l.proposedCourse && !l.jobOnly && (
                        <span className="truncate font-semibold text-[#4B5260]" title="등록한 상품에는 없고, 1순위 직업에 필요한 자격">
                          {l.proposedCourse} <span className="text-[11.5px] font-normal text-[#9AA1AD]">(등록 상품 아님)</span>
                        </span>
                      )}
                      {l.salesAngle && (
                        <span title={l.salesAngle} className="line-clamp-2 text-[12.5px] leading-snug break-keep text-[#4B5260]">
                          {l.salesAngle}
                        </span>
                      )}
                    </>
                  )}
                  {l.reasons.length > 0 && (
                    <span className="truncate text-[11.5px] text-[#9AA1AD]">등급 근거: {l.reasons.join(" · ")}</span>
                  )}
                  {!l.consult && !l.product && !l.productNote && (!l.proposedCourse || l.jobOnly) && !l.salesAngle && l.reasons.length === 0 && <Empty />}
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  {l.jobName ? <span className="truncate">{l.jobName}</span> : <Empty />}
                  {l.jobScore != null && (
                    <span className="flex-none rounded-[5px] bg-[#EEF2FF] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#3B5BDB]">
                      {l.jobScore}점
                    </span>
                  )}
                </span>
                <span title={l.held.join(", ") || undefined} className="flex min-w-0 flex-wrap items-center gap-1">
                  {l.held.slice(0, 2).map((t) => (
                    <span key={t} className="truncate rounded-[5px] bg-[#F1F2F4] px-1.5 py-[2px] text-xs text-[#4B5260]">
                      {t}
                    </span>
                  ))}
                  {l.held.length > 2 && <span className="text-xs text-[#6B7280]">+{l.held.length - 2}</span>}
                  {l.held.length === 0 && <Empty />}
                </span>
                <span className="truncate">{ar || <Empty />}</span>
                <span className="truncate">{l.employmentLabel || <Empty />}</span>
                {diagnosed(l) ? (
                  <>
                    <span className={cn(l.insurance === "no" && "font-semibold text-[#C2560C]")}>{INSURANCE[l.insurance!]}</span>
                    <span className={cn(l.incomeBand === "low" && "font-semibold text-[#C2560C]")}>
                      {l.incomeBand ? INCOME[l.incomeBand] : <Empty />}
                    </span>
                    {l.trainingWillingness ? <TrainingDots value={l.trainingWillingness} /> : <Empty />}
                  </>
                ) : (
                  <span className="col-span-3 text-xs text-[#9AA1AD]">지원금 진단 전</span>
                )}
                <span className={cn("justify-self-center", l.marketingConsent ? "text-[#1A9D5C]" : "text-[#C4C8CF]")}>
                  <span aria-hidden>{l.marketingConsent ? "✓" : "—"}</span>
                  <span className="sr-only">{l.marketingConsent ? "마케팅 동의" : "마케팅 미동의"}</span>
                </span>
              </div>
            );
          })}
          {rows.length === 0 && <div className="p-10 text-center text-[13px] text-[#9AA1AD]">{emptyText}</div>}
        </div>
      </div>
    </div>
  );
}
