"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JourneyChannel, JourneyLogin, JourneyMember, JourneyStage, MemberJourney } from "@/services/member-journey.service";

/*
  관리자 통계 > 한눈에 보기 > 회원 여정 트리.
  왼쪽 뿌리(전체 회원) → 가운데 단계 묶음(인원) → 오른쪽 회원 줄. 줄을 누르면 회원 상세(활동 기록)로 간다.
  선은 SVG 곡선, 글자 상자는 HTML 로 그린다(가로는 %, 세로는 px — 화면 폭이 바뀌어도 선이 상자에 붙는다).
*/

const STAGES: { key: JourneyStage; label: string; color: string; chip: string }[] = [
  { key: "joined", label: "가입만 함", color: "#94a3b8", chip: "bg-slate-100 text-slate-600" },
  { key: "assessed", label: "직업진단 완료", color: "#60a5fa", chip: "bg-blue-50 text-blue-700" },
  { key: "resume", label: "이력서 작성", color: "#a78bfa", chip: "bg-violet-50 text-violet-700" },
  { key: "applied", label: "공고 지원", color: "#34d399", chip: "bg-emerald-50 text-emerald-700" },
  { key: "consulted", label: "상담 신청", color: "#f59e0b", chip: "bg-amber-50 text-amber-700" },
];

const CHANNEL_LABEL: Record<JourneyChannel, string> = { web: "웹", app_ios: "아이폰", app_android: "안드로이드" };
const LOGIN_LABEL: Record<JourneyLogin, string> = { kakao: "카카오", naver: "네이버", apple: "애플", email: "이메일" };

type Filter = "all" | JourneyChannel | "recent";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "web", label: "웹" },
  { key: "app_ios", label: "아이폰" },
  { key: "app_android", label: "안드로이드" },
  { key: "recent", label: "최근 7일 가입" },
];

const ROW_H = 38;
const ROW_GAP = 8;
const GROUP_GAP = 18;
const VISIBLE = 7;
// 가로 위치(%): 뿌리 끝 · 묶음 가운데 · 줄 시작
const ROOT_RIGHT = 15;
const GROUP_X = 36;
const ROWS_LEFT = 50;

const DATE = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit" });

function matches(m: JourneyMember, f: Filter): boolean {
  if (f === "all") return true;
  if (f === "recent") return Date.now() - Date.parse(m.joinedAt) <= 7 * 86_400_000;
  return m.channel === f;
}

/** 가로는 %, 세로는 px 인 두 점을 잇는 부드러운 곡선(SVG viewBox 가로 0~100). */
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
}

export function MemberJourneyTree({ data }: { data: MemberJourney }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Partial<Record<JourneyStage, boolean>>>({});

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, data.members.filter((m) => matches(m, f.key)).length])),
    [data.members],
  );
  const members = data.members.filter((m) => matches(m, filter));

  // 세로 배치 계산: 묶음마다 줄(보이는 만큼 + 더보기 줄)을 쌓고, 묶음 상자는 그 줄들의 가운데에 둔다.
  const groups = layoutGroups(members, open);
  const last = groups[groups.length - 1];
  const totalH = Math.max(last ? last.bottom : ROW_H, ROW_H);
  const rootY = totalH / 2;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-label-1 font-medium",
              filter === f.key ? "border-brand-blue-400 bg-brand-blue-50 text-brand-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            {f.label}
            <span className="text-label-2 text-slate-400">{counts[f.key]}</span>
          </button>
        ))}
        <span className="ml-auto text-label-2 text-slate-400">회원 목록은 관리자 계정 제외 · 탈퇴 누적 {data.withdrawnCount}건</span>
      </div>

      <div className="relative w-full overflow-x-auto rounded-xl border border-slate-100 bg-white p-4">
        <div className="relative min-w-[900px]" style={{ height: totalH }}>
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 100 ${totalH}`} preserveAspectRatio="none" aria-hidden>
            {groups.map((g) => (
              <g key={g.key}>
                <path d={curve(ROOT_RIGHT, rootY, GROUP_X, g.centerY)} fill="none" stroke={g.color} strokeWidth={1.4} vectorEffect="non-scaling-stroke" opacity={0.7} />
                {g.rows.map((r) => (
                  <path key={r.m.id} d={curve(GROUP_X, g.centerY, ROWS_LEFT, r.y)} fill="none" stroke={g.color} strokeWidth={1.1} vectorEffect="non-scaling-stroke" opacity={0.55} />
                ))}
                {g.moreY !== undefined && (
                  <path d={curve(GROUP_X, g.centerY, ROWS_LEFT, g.moreY)} fill="none" stroke={g.color} strokeWidth={1.1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" opacity={0.55} />
                )}
              </g>
            ))}
          </svg>

          {/* 뿌리 */}
          <div className="absolute left-0 -translate-y-1/2" style={{ top: rootY, width: `${ROOT_RIGHT}%` }}>
            <div className="flex items-center justify-between gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-label-1 shadow-sm">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                <span className="size-2 rounded-full bg-brand-blue-500" />
                {filter === "all" ? "전체 회원" : FILTERS.find((f) => f.key === filter)?.label}
              </span>
              <span className="text-slate-500">{members.length}명</span>
            </div>
          </div>

          {/* 묶음 */}
          {groups.map((g) => (
            <div key={g.key} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ top: g.centerY, left: `${GROUP_X}%` }}>
              <span className={cn("relative whitespace-nowrap rounded-full px-2.5 py-1 text-label-2 font-bold ring-4 ring-white", g.chip)}>
                {g.label} {g.list.length}
              </span>
            </div>
          ))}

          {/* 회원 줄 */}
          {groups.flatMap((g) => [
            ...g.rows.map(({ m, y: ry }) => (
              <Link
                key={m.id}
                href={`/admin/users/${m.id}`}
                className="absolute right-0 flex -translate-y-1/2 items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 text-label-1 hover:border-slate-300 hover:bg-slate-50"
                style={{ top: ry, left: `${ROWS_LEFT}%`, height: ROW_H }}
              >
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{m.name}</span>
                <span className="hidden gap-1 lg:flex">
                  {m.did.assessed && <Badge>진단</Badge>}
                  {m.did.resume && <Badge>이력서</Badge>}
                  {m.did.applied && <Badge>지원</Badge>}
                  {m.did.consulted && <Badge>상담</Badge>}
                  {m.did.push && <Badge>알림</Badge>}
                </span>
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-label-2 text-slate-600">{LOGIN_LABEL[m.login]}</span>
                <span className="w-16 shrink-0 text-right text-label-2 text-slate-500">{CHANNEL_LABEL[m.channel]}</span>
                <span className="w-12 shrink-0 text-right text-label-2 text-slate-400">{DATE.format(new Date(m.joinedAt))}</span>
              </Link>
            )),
            ...(g.moreY !== undefined
              ? [
                  <button
                    key={`${g.key}-more`}
                    type="button"
                    onClick={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}
                    className="absolute right-0 flex -translate-y-1/2 items-center justify-between rounded-lg border border-dashed border-slate-200 bg-white px-3 text-label-1 text-slate-500 hover:bg-slate-50"
                    style={{ top: g.moreY, left: `${ROWS_LEFT}%`, height: ROW_H }}
                  >
                    {g.expanded ? "접기" : `${g.list.length - VISIBLE}명 더 보기`}
                    {g.expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </button>,
                ]
              : []),
            ...(g.rows.length === 0 && g.moreY === undefined
              ? [
                  <div
                    key={`${g.key}-empty`}
                    className="absolute right-0 flex -translate-y-1/2 items-center rounded-lg border border-dashed border-slate-100 px-3 text-label-2 text-slate-400"
                    style={{ top: g.centerY, left: `${ROWS_LEFT}%`, height: ROW_H }}
                  >
                    아직 없어요
                  </div>,
                ]
              : []),
          ])}
        </div>
      </div>
    </div>
  );
}

function layoutGroups(members: JourneyMember[], open: Partial<Record<JourneyStage, boolean>>) {
  const out = [];
  let top = 0;
  for (const s of STAGES) {
    const list = members.filter((m) => m.stage === s.key);
    const expanded = Boolean(open[s.key]);
    const shown = expanded ? list : list.slice(0, VISIBLE);
    const hasMore = list.length > VISIBLE;
    const rowCount = Math.max(1, shown.length + (hasMore ? 1 : 0));
    const rows = shown.map((m, i) => ({ m, y: top + i * (ROW_H + ROW_GAP) + ROW_H / 2 }));
    const moreY = hasMore ? top + shown.length * (ROW_H + ROW_GAP) + ROW_H / 2 : undefined;
    const height = rowCount * (ROW_H + ROW_GAP) - ROW_GAP;
    out.push({ ...s, list, rows, moreY, hasMore, expanded, centerY: top + height / 2, bottom: top + height });
    top += height + GROUP_GAP;
  }
  return out;
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded bg-brand-blue-50 px-1.5 py-0.5 text-label-2 font-medium text-brand-blue-700">{children}</span>;
}
