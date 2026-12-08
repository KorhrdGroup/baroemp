"use client";

import { useMemo, useState } from "react";
import { CONSULTATION_CHANNEL_LABELS } from "@/lib/consultation/constants";
import { ACTIVITY_EVENT_LABELS as ACTION_LABEL } from "@/lib/activity/event-labels";
import { cn } from "@/lib/utils";
import { POINT_NAME } from "@/lib/points/labels";
import type { ActivityEvent, UiEvent } from "@/types";

/*
  어드민 회원 상세 > 활동 기록.
  주요 행동(activity_events: 가입 · 공고 보기 · 찜 · 진단 …)과 화면 이동 · 누름 · 알림 열기(ui_events)를 시간순으로 합쳐 보여 준다.
  위: 요약(웹 · 아이폰 · 안드로이드 건수, 처음 · 마지막 활동, 많이 본 화면) / 아래: 날짜별 목록(종류 · 채널로 거르기).
*/

type Kind = "action" | "screen" | "click" | "push";
type Channel = "web" | "app_ios" | "app_android" | "server" | "unknown";

interface Row {
  id: string;
  at: string;
  kind: Kind;
  channel: Channel;
  title: string;
  detail?: string;
}

const CHANNEL_LABEL: Record<Channel, string> = {
  web: "웹",
  app_ios: "아이폰 앱",
  app_android: "안드로이드 앱",
  server: "자동",
  unknown: "-",
};

const CHANNEL_STYLE: Record<Channel, string> = {
  web: "bg-slate-100 text-slate-700",
  app_ios: "bg-blue-50 text-blue-700",
  app_android: "bg-emerald-50 text-emerald-700",
  server: "bg-amber-50 text-amber-700",
  unknown: "bg-slate-50 text-slate-500",
};

const KIND_LABEL: Record<Kind, string> = { action: "행동", screen: "화면", click: "누름", push: "알림" };
const KIND_STYLE: Record<Kind, string> = {
  action: "bg-baro-blue text-white",
  screen: "bg-slate-200 text-slate-700",
  click: "bg-violet-100 text-violet-700",
  push: "bg-orange-100 text-orange-700",
};

const SCREEN_NAMES: [RegExp, string][] = [
  [/^\/$/, "홈"],
  [/^\/jobs$/, "일자리 목록"],
  [/^\/jobs\/.+/, "공고 상세"],
  [/^\/benefits$/, "지원금"],
  [/^\/benefits\/result/, "지원금 찾기 결과"],
  [/^\/benefits\/.+/, "지원금 상세"],
  // /support 는 2026-12-08 부터 고객센터. 아래 둘은 그 전 지원금 기록(지금은 /benefits 로 넘어간다)
  [/^\/support$/, "고객센터"],
  [/^\/support\/result/, "지원금 찾기 결과"],
  [/^\/support\/.+/, "지원금 상세"],
  [/^\/resume$/, "이력서"],
  [/^\/resume\/.+\/edit$/, "이력서 편집"],
  [/^\/resume\/.+/, "이력서"],
  [/^\/cover-letter/, "자기소개서"],
  [/^\/assessment\/result/, "직업진단 결과"],
  [/^\/assessment/, "직업진단"],
  [/^\/consulting/, "취업 상담"],
  [/^\/mypage\/account/, "내 정보"],
  [/^\/mypage\/points/, POINT_NAME],
  [/^\/mypage/, "마이"],
  [/^\/login/, "로그인"],
  [/^\/signup/, "회원가입"],
  [/^\/onboarding/, "내 정보 입력"],
  [/^\/find-/, "계정 찾기"],
  [/^\/privacy/, "개인정보처리방침"],
  [/^\/terms/, "이용약관"],
];

function screenName(path?: string): string {
  if (!path) return "-";
  return SCREEN_NAMES.find(([re]) => re.test(path))?.[1] ?? path;
}

/**
 * 이름이 안 남은 누름(마이 · 이력서처럼 본인 글이 단추 글자가 될 수 있는 화면은 일부러 글자를 안 남긴다)은
 * 어디로 가는 단추인지로 이름을 붙인다. 갈 곳도 없으면 그 화면의 단추로.
 */
function unnamedButton(path?: string, target?: string): string {
  if (target && target !== path) return `${screenName(target)}(으)로 가는 단추`;
  return `${screenName(path)} 화면의 단추`;
}

function toChannel(source?: string): Channel {
  return source === "web" || source === "app_ios" || source === "app_android" || source === "server" ? source : "unknown";
}

function actionDetail(e: ActivityEvent): string | undefined {
  const m = e.metadata ?? {};
  // 상담 신청: 활동 기록에는 채널만 남는다(이름 · 연락처는 상담 신청 표에만).
  if (e.eventType === "consultation_requested" && typeof m.channel === "string") {
    return `${CONSULTATION_CHANNEL_LABELS[m.channel] ?? m.channel} 상담`;
  }
  const pick = ["title", "jobTitle", "programName", "name", "label", "keyword", "tab", "status"]
    .map((k) => m[k])
    .find((v) => typeof v === "string" && v.trim());
  if (typeof pick === "string") return pick.slice(0, 60);
  // 제목을 못 찾은 대상(지워진 공고 · 진단 등)은 번호를 보여 주지 않는다 — 관리자에게 의미가 없다(이사님 요청 15번).
  return undefined;
}

function buildRows(actions: ActivityEvent[], ui: UiEvent[]): Row[] {
  const rows: Row[] = [
    ...actions.map<Row>((e) => ({
      id: `a-${e.id}`,
      at: e.occurredAt,
      kind: "action",
      channel: toChannel(e.source),
      title: ACTION_LABEL[e.eventType] ?? e.eventType,
      detail: actionDetail(e),
    })),
    ...ui.map<Row>((e) => {
      if (e.eventType === "screen_viewed") {
        return {
          id: `u-${e.id}`,
          at: e.occurredAt,
          kind: "screen",
          channel: toChannel(e.source),
          title: screenName(e.path),
          detail: e.fromPath ? `${screenName(e.fromPath)}에서` : "처음 들어옴",
        };
      }
      if (e.eventType === "push_opened") {
        return {
          id: `u-${e.id}`,
          at: e.occurredAt,
          kind: "push",
          channel: toChannel(e.source),
          title: "알림 눌러 열기",
          detail: e.target ? `→ ${screenName(e.target)}` : undefined,
        };
      }
      return {
        id: `u-${e.id}`,
        at: e.occurredAt,
        kind: "click",
        channel: toChannel(e.source),
        title: e.label?.trim() ? `"${e.label.trim()}"` : unnamedButton(e.path, e.target),
        detail: [e.zone, `${screenName(e.path)} 화면`, e.target && e.target !== e.path ? `→ ${screenName(e.target)}` : null]
          .filter(Boolean)
          .join(" · "),
      };
    }),
  ];
  return rows.sort((a, b) => (a.at < b.at ? 1 : -1));
}

const KST_DATE = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" });
const KST_TIME = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const KST_FULL = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

type KindFilter = "all" | Kind;
type ChannelFilter = "all" | "web" | "app";

const PAGE = 80;

export function UserActivityTimeline({ actions, uiEvents }: { actions: ActivityEvent[]; uiEvents: UiEvent[] }) {
  const rows = useMemo(() => buildRows(actions, uiEvents), [actions, uiEvents]);
  const [kind, setKind] = useState<KindFilter>("all");
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [shown, setShown] = useState(PAGE);

  const summary = useMemo(() => {
    const byChannel = { web: 0, app_ios: 0, app_android: 0 };
    const screens = new Map<string, number>();
    for (const r of rows) {
      if (r.channel in byChannel) byChannel[r.channel as keyof typeof byChannel] += 1;
      if (r.kind === "screen") screens.set(r.title, (screens.get(r.title) ?? 0) + 1);
    }
    const topScreens = [...screens.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return {
      byChannel,
      first: rows.at(-1)?.at,
      last: rows[0]?.at,
      topScreens,
      clicks: rows.filter((r) => r.kind === "click").length,
    };
  }, [rows]);

  const filtered = rows.filter(
    (r) =>
      (kind === "all" || r.kind === kind) &&
      (channel === "all" || (channel === "web" ? r.channel === "web" : r.channel === "app_ios" || r.channel === "app_android")),
  );
  const visible = filtered.slice(0, shown);

  const groups: { day: string; rows: Row[] }[] = [];
  for (const r of visible) {
    const day = KST_DATE.format(new Date(r.at));
    const last = groups.at(-1);
    if (last?.day === day) last.rows.push(r);
    else groups.push({ day, rows: [r] });
  }

  if (rows.length === 0) {
    return <p className="text-label-1 text-slate-500">아직 쌓인 활동 기록이 없어요.</p>;
  }

  return (
    <div className="space-y-4">
      {/* 요약 */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="웹 (불러온 기록 중)" value={summary.byChannel.web} />
        <Stat label="아이폰 앱" value={summary.byChannel.app_ios} />
        <Stat label="안드로이드 앱" value={summary.byChannel.app_android} />
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-label-2 text-slate-500">불러온 기록의 처음 · 마지막</p>
          <p className="mt-1 text-label-1 font-semibold text-slate-800">{summary.first ? KST_FULL.format(new Date(summary.first)) : "-"}</p>
          <p className="text-label-1 font-semibold text-slate-800">{summary.last ? KST_FULL.format(new Date(summary.last)) : "-"}</p>
        </div>
      </div>
      {summary.topScreens.length > 0 && (
        <p className="text-label-1 text-slate-600">
          <span className="font-semibold text-slate-800">많이 본 화면</span>{" "}
          {summary.topScreens.map(([name, n]) => `${name} ${n}회`).join(" · ")}
          <span className="ml-2 text-slate-400">누름 {summary.clicks}회</span>
        </p>
      )}

      {/* 거르기 */}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "action", "screen", "click", "push"] as const).map((k) => (
          <FilterChip key={k} active={kind === k} onClick={() => { setKind(k); setShown(PAGE); }}>
            {k === "all" ? "전체" : k === "action" ? "주요 행동" : k === "screen" ? "화면 이동" : k === "click" ? "누름" : "알림 열기"}
          </FilterChip>
        ))}
        <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden />
        {(["all", "web", "app"] as const).map((c) => (
          <FilterChip key={c} active={channel === c} onClick={() => { setChannel(c); setShown(PAGE); }}>
            {c === "all" ? "웹 + 앱" : c === "web" ? "웹만" : "앱만"}
          </FilterChip>
        ))}
        <span className="ml-auto text-label-2 text-slate-400">
          {filtered.length.toLocaleString("ko-KR")}건 (최근 주요 행동 200건 · 화면/누름 500건까지)
        </span>
      </div>

      {/* 날짜별 목록 */}
      <div className="space-y-5">
        {groups.map((g) => (
          <div key={g.day}>
            <p className="mb-1.5 text-label-1 font-bold text-slate-700">{g.day}</p>
            <ul className="divide-y divide-slate-50 rounded-lg border border-slate-100">
              {g.rows.map((r) => (
                <li key={r.id} className="flex items-start gap-3 px-3 py-2 text-label-1">
                  <time className="w-[68px] shrink-0 pt-0.5 font-mono text-label-2 text-slate-400">{KST_TIME.format(new Date(r.at))}</time>
                  <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-label-2 font-semibold", KIND_STYLE[r.kind])}>{KIND_LABEL[r.kind]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-slate-800">{r.title}</span>
                    {r.detail && <span className="ml-2 text-slate-500">{r.detail}</span>}
                  </span>
                  <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-label-2", CHANNEL_STYLE[r.channel])}>{CHANNEL_LABEL[r.channel]}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {filtered.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="w-full rounded-lg border border-slate-200 py-2 text-label-1 font-semibold text-slate-600 hover:bg-slate-50"
        >
          더 보기 ({(filtered.length - shown).toLocaleString("ko-KR")}건 남음)
        </button>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-label-2 text-slate-500">{label}</p>
      <p className="mt-1 text-title-3 font-bold text-slate-800">{value.toLocaleString("ko-KR")}건</p>
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-label-1 font-medium",
        active ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
      )}
    >
      {children}
    </button>
  );
}
