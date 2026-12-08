"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { DESIRED_START_TIMING_LABELS } from "@/lib/labels";
import { TRAINING_LABELS, type UpsellMember, type UpsellSegment, type UpsellSegmentInfo } from "@/lib/upsell/classify";
import type { DesiredStartTiming } from "@/types";
import { useRowOpen } from "./use-row-open";

/*
  관리자 > 업셀링 분류. 2026-12-03 디자인 시안(UpsellClassificationPage) 기준.
  위: 묶음 카드(누르면 그 묶음만). 아래: 묶음 순 → 취업 시기 빠른 순 목록. 분류 전 회원은 맨 아래 한 줄로 모은다.
  2026-12-04 이사님 요청 6번: 묶음은 상품 기준 — 관리자 > 권할 상품에 등록한 상품마다 "○○ 대상" + 공고만 연결 · 해당 없음 · 분류 전.
  분류 규칙은 lib/upsell/classify(상품 맞추기는 lib/products/match)에 있다(화면은 보여주기만).
*/

/** 상품 묶음 색(등록 순서대로 돌려 쓴다). 나머지 묶음 색은 고정. */
const PRODUCT_LOOKS = [
  { cls: "bg-[#FDECEC] text-[#D93036]", ring: "#D93036" },
  { cls: "bg-[#FFF1E3] text-[#C2560C]", ring: "#C2560C" },
  { cls: "bg-[#EAF0FF] text-[#1F5EFF]", ring: "#1F5EFF" },
  { cls: "bg-[#F3E8FF] text-[#7E22CE]", ring: "#7E22CE" },
];
const FIXED_LOOKS: Record<string, { cls: string; ring: string }> = {
  job_now: { cls: "bg-[#E6F6EE] text-[#15803D]", ring: "#15803D" },
  none: { cls: "bg-[#F6F7F9] text-[#4B5260]", ring: "#4B5260" },
  unknown: { cls: "bg-[#F1F2F4] text-[#6B7280]", ring: "#6B7280" },
};
type SegLook = { label: string; action: string; cls: string; ring: string; order: number };
/** 분류 전 회원 이름표는 이만큼만 보이고 나머지는 "외 N명". */
const PENDING_SHOWN = 30;

const TIMING_ORDER: Record<string, number> = {
  immediately: 0,
  within_1_month: 1,
  within_3_months: 2,
  within_6_months: 3,
  undecided: 4,
};
const timingRank = (t?: string) => (t && t in TIMING_ORDER ? TIMING_ORDER[t] : 5);
const timingLabel = (t?: string) => (t ? (DESIRED_START_TIMING_LABELS[t as DesiredStartTiming] ?? t) : undefined);

/** 교육 의향 칸과 같은 말만 되풀이하는 근거는 숨긴다(디자인 시안 기준). */
const TRIVIAL_REASONS = new Set(["짧은 교육 가능", "교육 없이 바로 취업 희망"]);

const COLS = "grid-cols-[120px_210px_170px_110px_240px_minmax(0,1fr)]";
const Empty = () => <span className="text-[#C4C8CF]">—</span>;

function Badge({ look }: { look?: SegLook }) {
  return (
    <span className={cn("justify-self-start rounded-md px-2 py-[3px] text-xs font-semibold whitespace-nowrap", look?.cls)}>
      {look?.label ?? "—"}
    </span>
  );
}

export function UpsellView({ members, segments }: { members: UpsellMember[]; segments: UpsellSegmentInfo[] }) {
  const rowOpen = useRowOpen();
  const SEG = useMemo(() => {
    let i = 0;
    return Object.fromEntries(
      segments.map((s, order) => [
        s.key,
        { ...(FIXED_LOOKS[s.key] ?? PRODUCT_LOOKS[i++ % PRODUCT_LOOKS.length]), label: s.label, action: s.offer, order },
      ]),
    ) as Record<UpsellSegment, SegLook>;
  }, [segments]);
  const SEG_KEYS = segments.map((s) => s.key);
  // 고른 묶음은 주소(?seg=)가 기준이다. 새로고침 · 회원 상세 갔다 뒤로 와도 · 링크를 넘겨도 같은 묶음이 보인다.
  // history.replaceState 는 Next 가 감지해 useSearchParams 도 같이 바뀐다(서버를 다시 부르지 않음).
  const raw = useSearchParams().get("seg");
  const seg = raw && Object.hasOwn(SEG, raw) ? (raw as UpsellSegment) : null;
  const setSeg = (next: UpsellSegment | null) =>
    window.history.replaceState(null, "", next ? `/admin/upsell?seg=${next}` : "/admin/upsell");

  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const r = Object.fromEntries(segments.map((s) => [s.key, 0])) as Record<UpsellSegment, number>;
    for (const m of members) r[m.segment] = (r[m.segment] ?? 0) + 1;
    return r;
  }, [members, segments]);
  const order = (k: UpsellSegment) => SEG[k]?.order ?? 99;

  const term = q.trim().toLowerCase();
  const match = (m: UpsellMember) => !term || m.name.toLowerCase().includes(term);
  const rows = members
    .filter((m) => m.segment !== "unknown" && (!seg || m.segment === seg) && match(m))
    .sort((a, b) => order(a.segment) - order(b.segment) || timingRank(a.startTiming) - timingRank(b.startTiming));
  const pending = members.filter((m) => m.segment === "unknown" && match(m));
  const showPending = (!seg || seg === "unknown") && pending.length > 0;
  const pendingNoAssess = pending.filter((m) => !m.assessedAt).length;

  return (
    <div className="flex flex-col gap-5 text-[#191C22]">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">업셀링 분류</h1>
          <p className="text-[13px] text-[#6B7280]">
            관리자 &gt; 권할 상품에 등록한 상품 기준. 직업진단 1순위 직업 · 보유 자격 · 학력이 상품 조건과 맞으면 &lsquo;○○ 대상&rsquo;,
            교육 의향 &lsquo;없음&rsquo;은 &lsquo;공고만 연결&rsquo;, 교육 의향을 직접 답하지 않은 회원은 &lsquo;분류 전&rsquo;에 모읍니다.
          </p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="이름 검색"
          aria-label="이름으로 찾기"
          className="h-[38px] w-60 rounded-lg border border-[#E2E5EA] bg-white px-3 text-[13px] outline-none focus:border-[#1F5EFF]"
        />
      </header>

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
        {SEG_KEYS.map((k) => {
          const c = SEG[k];
          const on = seg === k;
          const n = counts[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setSeg(on ? null : k)}
              style={on ? { borderColor: c.ring, boxShadow: `0 0 0 1px ${c.ring}` } : undefined}
              className={cn(
                "flex flex-col gap-2 rounded-xl border border-[#E6E8EC] bg-white px-4 py-3.5 text-left transition hover:border-[#C9CED6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5EFF]",
                n === 0 && !on && "opacity-55",
              )}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className={cn("rounded-md px-2 py-[3px] text-xs font-semibold whitespace-nowrap", c.cls)}>{c.label}</span>
                <span className="text-[22px] font-bold tabular-nums">
                  {n.toLocaleString("ko-KR")}
                  <span className="ml-0.5 text-[13px] font-medium text-[#6B7280]">명</span>
                </span>
              </span>
              <span className="text-[12.5px] text-[#6B7280]">{c.action}</span>
            </button>
          );
        })}
      </div>

      {seg !== "unknown" && (
        <div className="overflow-x-auto rounded-xl border border-[#E6E8EC] bg-white">
          <div className="min-w-[1080px]">
            <div
              className={cn(
                "grid h-10 items-center gap-x-4 border-b border-[#ECEEF1] bg-[#F6F7F9] px-5 text-xs font-semibold text-[#6B7280]",
                COLS,
              )}
            >
              <span>분류</span>
              <span>이름 · 권하는 이유</span>
              <span>교육 의향</span>
              <span>취업 시기</span>
              <span>1순위 직업</span>
              <span>보유 자격</span>
            </div>
            {rows.map((m) => {
              const t = timingRank(m.startTiming);
              const soon = t <= 1;
              const held = m.heldQualifications;
              const reason = TRIVIAL_REASONS.has(m.reason) ? null : m.reason;
              return (
                <div
                  key={m.id}
                  {...rowOpen(`/admin/users/${m.id}`)}
                  className={cn(
                    "grid min-h-14 cursor-pointer items-center gap-x-4 border-b border-[#F0F1F4] px-5 py-2 text-[13.5px] text-[#2B2F36] last:border-b-0 hover:bg-[#F5F8FF] focus-visible:bg-[#F5F8FF] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1F5EFF]",
                    COLS,
                  )}
                >
                  <Badge look={SEG[m.segment]} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 font-semibold text-[#191C22]">
                      <span className="truncate">{m.name}</span>
                      {m.consulted && (
                        <span className="flex-none rounded bg-[#EEF2FF] px-[5px] py-px text-[10.5px] font-semibold text-[#1F5EFF]">
                          상담 신청
                        </span>
                      )}
                    </span>
                    {reason && (
                      <span title={reason} className="truncate text-xs text-[#6B7280]">
                        {reason}
                      </span>
                    )}
                    {m.cautions.length > 0 && <span className="truncate text-[11.5px] text-[#C2560C]">{m.cautions.join(" · ")}</span>}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {m.training ? TRAINING_LABELS[m.training] : <Empty />}
                  </span>
                  <span className={soon ? "font-semibold text-[#191C22]" : "text-[#4B5260]"}>
                    {timingLabel(m.startTiming) ?? <Empty />}
                  </span>
                  <span className="flex min-w-0 flex-col gap-[3px]">
                    {m.topOccupation ? (
                      <span className="flex items-baseline gap-1.5">
                        <span className="truncate">{m.topOccupation}</span>
                        {m.topScore != null && <span className="flex-none text-xs text-[#9AA1AD]">{m.topScore}점</span>}
                      </span>
                    ) : (
                      <Empty />
                    )}
                    {m.missingQualifications.length > 0 && (
                      <span title={m.missingQualifications.join(", ")} className="truncate text-xs font-semibold text-[#D93036]">
                        필요 자격 · {m.missingQualifications.join(", ")}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-1">
                    {held.slice(0, 2).map((t) => (
                      <span key={t} className="rounded-[5px] bg-[#F1F2F4] px-2 py-[3px] text-xs text-[#4B5260]">
                        {t}
                      </span>
                    ))}
                    {held.length > 2 && (
                      <span title={held.slice(2).join(", ")} className="px-1.5 py-[3px] text-xs text-[#6B7280]">
                        +{held.length - 2}
                      </span>
                    )}
                    {held.length === 0 && <Empty />}
                  </span>
                </div>
              );
            })}
            {rows.length === 0 && (
              <div className="p-10 text-center text-[13px] text-[#9AA1AD]">
                {term ? "검색 결과가 없습니다" : members.length === 0 ? "아직 회원이 없어요" : "해당 분류에 회원이 없습니다"}
              </div>
            )}
          </div>
        </div>
      )}

      {showPending && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-[#D6D9DF] bg-white px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge look={SEG.unknown} />
            <span className="text-[13.5px] text-[#2B2F36]">
              <b>{pending.length.toLocaleString("ko-KR")}명</b>
              <span className="ml-1 text-xs text-[#6B7280]">
                (진단 전 {pendingNoAssess.toLocaleString("ko-KR")} · 교육 의향 답 없음{" "}
                {(pending.length - pendingNoAssess).toLocaleString("ko-KR")})
              </span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {pending.slice(0, PENDING_SHOWN).map((m) => (
                <Link
                  key={m.id}
                  href={`/admin/users/${m.id}`}
                  prefetch={false}
                  title={m.reason}
                  className="rounded-[5px] bg-[#F6F7F9] px-[9px] py-[3px] text-[13px] text-[#4B5260] hover:bg-[#ECEEF1]"
                >
                  {m.name}
                </Link>
              ))}
              {pending.length > PENDING_SHOWN && (
                <span className="px-1 py-[3px] text-[13px] text-[#6B7280]">
                  외 {(pending.length - PENDING_SHOWN).toLocaleString("ko-KR")}명 · 이름으로 찾아보세요
                </span>
              )}
            </div>
          </div>
          {/* 분류 전 회원에게 한 번에 보내는 기능은 아직 없다 → 그렇게 적고 앱 푸시 화면만 열어 준다. */}
          <div className="flex flex-none flex-col items-end gap-1">
            <Link
              href="/admin/push"
              className="flex h-[34px] items-center rounded-lg bg-[#191C22] px-3.5 text-[13px] font-semibold text-white hover:bg-[#2B2F36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5EFF]"
            >
              앱 푸시 화면 열기
            </Link>
            <span className="text-[11.5px] text-[#9AA1AD]">분류 전 회원 일괄 발송은 아직 없어요 · 한 명씩 보내야 해요</span>
          </div>
        </div>
      )}
      {seg === "unknown" && pending.length === 0 && (
        <p className="rounded-xl border border-[#E6E8EC] bg-white p-10 text-center text-[13px] text-[#9AA1AD]">
          {term ? "검색 결과가 없습니다" : "분류 전 회원이 없습니다"}
        </p>
      )}
    </div>
  );
}
