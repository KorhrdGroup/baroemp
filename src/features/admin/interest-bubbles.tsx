"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { InterestKeyword, InterestKind } from "@/services/interest-keywords.service";
import { loadInterestRelatedAction } from "./interest-actions";

/*
  관리자 > 시각화 > 관심 키워드.
  왼쪽: 관심 둔 사람 수만큼 커지는 버블(공공데이터포털 키워드 버블처럼). 색은 종류(검색어 · 직종 · 지역 · 지원금).
  버블을 누르면 오른쪽에 "이 말에 관심 둔 사람들이 함께 본 것" 연결망(가운데 노드 + 둘레 노드).
*/

const KIND_META: Record<InterestKind, { label: string; fill: string; text: string; chip: string }> = {
  occupation: { label: "본 직종", fill: "#6d5bd0", text: "#0f172a", chip: "bg-violet-50 text-violet-700 border-violet-200" },
  search: { label: "검색어", fill: "#2f6fe4", text: "#0f172a", chip: "bg-blue-50 text-blue-700 border-blue-200" },
  region: { label: "지역", fill: "#14a37f", text: "#0f172a", chip: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  support: { label: "지원금", fill: "#f0a020", text: "#0f172a", chip: "bg-amber-50 text-amber-700 border-amber-200" },
};
const KIND_ORDER: InterestKind[] = ["occupation", "search", "region", "support"];

const W = 760;
const H = 540;

interface Bubble {
  k: InterestKeyword;
  x: number;
  y: number;
  r: number;
}

/**
 * 큰 것부터 가운데에서 나선을 그리며 겹치지 않는 자리를 찾는다.
 * 크기는 사람 수에 비례하되, 모든 버블 넓이의 합이 그림판의 약 55% 가 되게 맞춘다(개수가 많아도 다 들어가게).
 */
function packBubbles(items: InterestKeyword[]): Bubble[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => b.people - a.people || b.hits - a.hits);
  const weights = sorted.map((k) => 1 + k.people);
  const sum = weights.reduce((acc, w) => acc + w, 0);
  const scale = Math.sqrt((W * H * 0.55) / (Math.PI * sum));
  const placed: Bubble[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const k = sorted[i];
    let r = Math.min(95, Math.max(16, Math.sqrt(weights[i]) * scale));
    let found: Bubble | null = null;
    // 자리가 없으면 조금씩 줄여 다시 찾는다.
    for (let attempt = 0; attempt < 4 && !found; attempt++, r *= 0.85) {
      for (let theta = 0; theta < 220 && !found; theta += 0.12) {
        const dist = 3 * theta;
        const x = W / 2 + Math.cos(theta) * dist;
        const y = H / 2 + Math.sin(theta) * dist * 0.75;
        if (x - r < 2 || x + r > W - 2 || y - r < 2 || y + r > H - 2) continue;
        if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + r + 3)) found = { k, x, y, r };
      }
    }
    if (found) placed.push(found);
  }
  return placed;
}

/** 버블 안 글자 크기: 원이 클수록 크게. */
function fontFor(r: number): number {
  return Math.max(11, Math.min(20, Math.round(r / 3.2)));
}

/** 버블 안 글자: 괄호 설명은 빼고(전체 이름은 마우스를 올리면 보인다), 원 지름의 80% 안에 들어가게 줄인다. */
function short(label: string, r: number, fontSize = fontFor(r)): string {
  const base = label.replace(/\([^)]*\)/g, "").trim() || label;
  const max = Math.max(2, Math.floor((r * 2 * 0.8) / fontSize));
  return base.length > max ? `${base.slice(0, max - 1)}…` : base;
}

export function InterestBubbles({ data, days }: { data: InterestKeyword[]; days: number }) {
  const [kinds, setKinds] = useState<Set<InterestKind>>(new Set(KIND_ORDER));
  const [selected, setSelected] = useState<InterestKeyword | null>(null);
  const [related, setRelated] = useState<InterestKeyword[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const shownItems = useMemo(() => data.filter((k) => kinds.has(k.kind)), [data, kinds]);
  const bubbles = useMemo(() => packBubbles(shownItems), [shownItems]);
  const omitted = shownItems.length - bubbles.length;
  const countByKind = useMemo(() => {
    const m = new Map<InterestKind, number>();
    for (const k of data) m.set(k.kind, (m.get(k.kind) ?? 0) + 1);
    return m;
  }, [data]);

  function toggle(kind: InterestKind) {
    setKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next.size === 0 ? new Set(KIND_ORDER) : next;
    });
  }

  // 빠르게 연달아 누르면 늦게 온 예전 응답이 지금 고른 것을 덮지 않게, 마지막 요청만 반영한다.
  const lastRequest = useRef(0);
  function pick(k: InterestKeyword) {
    const id = ++lastRequest.current;
    setSelected(k);
    setRelated([]);
    setError(null);
    startTransition(async () => {
      try {
        const res = await loadInterestRelatedAction(days, k.kind, k.key);
        if (id === lastRequest.current) setRelated(res);
      } catch {
        if (id === lastRequest.current) {
          setRelated([]);
          setError("연결된 키워드를 불러오지 못했어요.");
        }
      }
    });
  }

  if (data.length === 0) {
    return <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-label-1 text-slate-500">이 기간에 쌓인 관심 기록이 없어요.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {KIND_ORDER.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => toggle(kind)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-label-1 font-medium",
              kinds.has(kind) ? KIND_META[kind].chip : "border-slate-200 bg-white text-slate-400",
            )}
          >
            <span className="size-2 rounded-full" style={{ background: KIND_META[kind].fill }} />
            {KIND_META[kind].label}
            <span className="text-label-2 opacity-70">{countByKind.get(kind) ?? 0}</span>
          </button>
        ))}
        <span className="ml-auto text-label-2 text-slate-400">
          버블 크기 = 관심 둔 사람 수 · 누르면 함께 본 것 · 검색어는 2명 이상 찾은 것만
          {omitted > 0 ? ` · ${omitted}개는 자리가 없어 생략` : ""}
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="overflow-x-auto rounded-xl border border-slate-100 bg-white p-2">
          <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full min-w-[560px]" role="img" aria-label="관심 키워드 버블">
            <defs>
              {KIND_ORDER.map((kind) => (
                <radialGradient key={kind} id={`g-${kind}`} cx="35%" cy="30%" r="75%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
                  <stop offset="100%" stopColor={KIND_META[kind].fill} stopOpacity="1" />
                </radialGradient>
              ))}
            </defs>
            {bubbles.map((b) => {
              const isSel = selected?.kind === b.k.kind && selected.key === b.k.key;
              return (
                <g key={`${b.k.kind}:${b.k.key}`} className="cursor-pointer" onClick={() => pick(b.k)}>
                  <title>{`${KIND_META[b.k.kind].label} · ${b.k.label} — ${b.k.people}명 (${b.k.hits}건)`}</title>
                  <circle
                    cx={b.x}
                    cy={b.y}
                    r={b.r}
                    fill={`url(#g-${b.k.kind})`}
                    stroke={isSel ? "#0f172a" : "white"}
                    strokeWidth={isSel ? 3 : 1.5}
                    opacity={selected && !isSel ? 0.75 : 1}
                  />
                  <text
                    x={b.x}
                    y={b.y - (b.r > 34 ? 4 : 0)}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={KIND_META[b.k.kind].text}
                    fontSize={fontFor(b.r)}
                    fontWeight={700}
                  >
                    {short(b.k.label, b.r)}
                  </text>
                  {b.r > 34 && (
                    <text x={b.x} y={b.y + b.r / 3} textAnchor="middle" fill={KIND_META[b.k.kind].text} fontSize={11} opacity={0.85}>
                      {b.k.people}명
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <RelatedPanel selected={selected} related={related} pending={pending} error={error} onClose={() => setSelected(null)} />
      </div>
    </div>
  );
}

function RelatedPanel({
  selected,
  related,
  pending,
  error,
  onClose,
}: {
  selected: InterestKeyword | null;
  related: InterestKeyword[];
  pending: boolean;
  error: string | null;
  onClose: () => void;
}) {
  if (!selected) {
    return (
      <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-dashed border-slate-200 p-6 text-center text-label-1 text-slate-400">
        버블을 누르면, 그 말에 관심 둔 사람들이
        <br />
        함께 본 직종 · 지역 · 검색어 · 지원금이 여기 이어져요.
      </div>
    );
  }

  // 가운데 노드 + 둘레 노드(최대 12개)
  const nodes = related.slice(0, 12);
  const cx = 180;
  const cy = 150;
  const R = 112;
  const maxP = Math.max(1, ...nodes.map((n) => n.people));

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-label-2 font-semibold" style={{ color: KIND_META[selected.kind].fill }}>
            {KIND_META[selected.kind].label}
          </p>
          <p className="truncate text-body-1 font-bold text-slate-900">{selected.label}</p>
          <p className="text-label-2 text-slate-500">
            {selected.people}명 · {selected.hits}건
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100">
          <X className="size-4" />
        </button>
      </div>

      {pending ? (
        <div className="flex h-[300px] items-center justify-center text-slate-400">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : error ? (
        <p className="mt-6 text-label-1 text-red-600">{error}</p>
      ) : nodes.length === 0 ? (
        <p className="mt-6 text-label-1 text-slate-500">함께 관심 둔 다른 것이 아직 없어요.</p>
      ) : (
        <>
          <svg viewBox="0 0 360 300" className="mt-2 h-auto w-full" role="img" aria-label="함께 본 것 연결망">
            {nodes.map((n, i) => {
              const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
              const x = cx + Math.cos(a) * R;
              const y = cy + Math.sin(a) * R * 0.92;
              return <line key={`l-${i}`} x1={cx} y1={cy} x2={x} y2={y} stroke="#cbd5e1" strokeWidth={1 + (n.people / maxP) * 2} strokeDasharray={n.kind === selected.kind ? "0" : "4 3"} />;
            })}
            <polygon
              points={Array.from({ length: 8 }, (_, i) => {
                const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
                return `${cx + Math.cos(a) * 30},${cy + Math.sin(a) * 30}`;
              }).join(" ")}
              fill={KIND_META[selected.kind].fill}
            />
            <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" fill={selected.kind === "occupation" || selected.kind === "search" ? "#fff" : "#0f172a"} fontSize={12} fontWeight={700}>
              {short(selected.label, 30, 12)}
            </text>
            {nodes.map((n, i) => {
              const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
              const x = cx + Math.cos(a) * R;
              const y = cy + Math.sin(a) * R * 0.92;
              const r = 14 + (n.people / maxP) * 12;
              return (
                <g key={`n-${i}`}>
                  <title>{`${KIND_META[n.kind].label} · ${n.label} — ${n.people}명`}</title>
                  <circle cx={x} cy={y} r={r} fill={KIND_META[n.kind].fill} opacity={0.9} />
                  <text x={x} y={y + r + 11} textAnchor="middle" fontSize={10.5} fill="#334155" fontWeight={600}>
                    {short(n.label, 44, 10.5)}
                  </text>
                </g>
              );
            })}
          </svg>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {related.map((n) => (
              <li key={`${n.kind}:${n.key}`} className="flex items-center gap-2 text-label-1">
                <span className="size-2 shrink-0 rounded-full" style={{ background: KIND_META[n.kind].fill }} />
                <span className="w-12 shrink-0 text-label-2 text-slate-400">{KIND_META[n.kind].label}</span>
                <span className="min-w-0 flex-1 truncate text-slate-800">{n.label}</span>
                <span className="shrink-0 text-label-2 text-slate-500">{n.people}명</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
