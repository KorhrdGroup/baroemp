"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { Loader2, X } from "lucide-react";
import type { InterestKeyword, InterestKind } from "@/services/interest-keywords.service";
import { loadInterestRelatedAction } from "./interest-actions";

/*
  관리자 > 시각화 > 관심 키워드. 2026-12-03 디자인 시안(KeywordWordcloud) 기준.
  왼쪽: 관심 둔 사람 수만큼 글자가 커지는 낱말 구름. 색은 종류(본 직종 · 검색어 · 지역 · 지원금).
  낱말을 누르면 오른쪽에 "이 말에 관심 둔 사람들이 함께 본 것"과 사람 수 막대, 구름에서는 그것들만 진하게.
  아무것도 안 골랐을 때 오른쪽은 많이 찾은 키워드 10개.
*/

const FONT = '"Pretendard Variable", Pretendard, system-ui, sans-serif';

const KINDS: Record<InterestKind, { label: string; deep: string; mid: string; bg: string; border: string }> = {
  occupation: { label: "본 직종", deep: "#5B3FD0", mid: "#8468E0", bg: "#F3F0FF", border: "#DCD3FB" },
  search: { label: "검색어", deep: "#1F5FE0", mid: "#4C84F0", bg: "#EEF4FF", border: "#CFDDFB" },
  region: { label: "지역", deep: "#0E8462", mid: "#2BA57F", bg: "#EAF8F2", border: "#C6EBDC" },
  support: { label: "지원금", deep: "#C76A06", mid: "#DE8A24", bg: "#FFF5E8", border: "#F8DDB7" },
};
const KIND_ORDER: InterestKind[] = ["occupation", "search", "region", "support"];

const HEIGHT = 600;
const MAX_FONT = 68;

interface Placed {
  x: number;
  y: number;
  fs: number;
  cfs: number;
}

const idOf = (k: { kind: InterestKind; key: string }) => `${k.kind}:${k.key}`;

/** 같은 글자면 같은 자리에서 나선을 시작하게 하는 작은 난수 */
function seeded(text: string): number {
  let s = 11;
  for (const ch of text) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296;
}

/**
 * 큰 낱말부터 가운데에서 나선을 그리며 겹치지 않는 자리를 찾는다(글자 상자끼리 충돌 검사).
 * 글자 크기는 사람 수의 제곱근에 비례 - 1명과 9명이 9배가 아니라 3배 차이로 보여 작은 것도 읽힌다.
 */
function computeLayout(items: InterestKeyword[], W: number, H: number, minC: number, maxC: number): Record<string, Placed> {
  const ctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (!ctx || W <= 0 || H <= 0) return {};
  const scale = Math.min(1, W / 860);
  const minF = Math.round(14 * Math.max(0.85, scale));
  const maxF = Math.round(MAX_FONT * scale);
  const size = (c: number) => {
    // 모두 같은 수(초기엔 다 1명)면 작은 쪽 크기로 - 중간 크기면 칸에 다 안 들어가 많이 빠진다.
    const t = maxC === minC ? 0.2 : Math.sqrt((c - minC) / (maxC - minC));
    return Math.round(minF + (maxF - minF) * t);
  };

  const sorted = [...items].sort((a, b) => b.people - a.people || b.label.length - a.label.length);
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const out: Record<string, Placed> = {};
  const ex = Math.max(1, W / H);

  for (const w of sorted) {
    const fs = size(w.people);
    const cfs = Math.max(10, Math.round(fs * 0.36));
    ctx.font = `${fs >= 34 ? 800 : 700} ${fs}px ${FONT}`;
    let bw = ctx.measureText(w.label).width + 8;
    ctx.font = `600 ${cfs}px ${FONT}`;
    bw += ctx.measureText(String(w.people)).width + 3;
    const bh = fs + 4;
    const r0 = seeded(idOf(w)) * Math.PI * 2;

    for (let t = 0; t < 16000; t++) {
      const a = t * 0.12 + r0;
      const r = t * 0.06;
      const x = W / 2 + Math.cos(a) * r * ex * 0.9 - bw / 2;
      const y = H / 2 + Math.sin(a) * r * 0.9 - bh / 2;
      if (x < 6 || y < 6 || x + bw > W - 6 || y + bh > H - 6) continue;
      const p = 2;
      const hit = placed.some((q) => x < q.x + q.w + p && x + bw + p > q.x && y < q.y + q.h + p && y + bh + p > q.y);
      if (!hit) {
        placed.push({ x, y, w: bw, h: bh });
        out[idOf(w)] = { x: Math.round(x), y: Math.round(y), fs, cfs };
        break;
      }
    }
  }
  return out;
}

export function InterestBubbles({ data, days }: { data: InterestKeyword[]; days: number }) {
  const [off, setOff] = useState<Partial<Record<InterestKind, boolean>>>({});
  const [selected, setSelected] = useState<InterestKeyword | null>(null);
  const [related, setRelated] = useState<InterestKeyword[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [pos, setPos] = useState<Record<string, Placed>>({});
  // 위치를 계산한 낱말 목록. 종류를 켜고 끈 직후 위치가 아직 옛것일 때 "생략" 수를 세지 않으려고 둔다.
  const [laidOut, setLaidOut] = useState<InterestKeyword[] | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [pending, startTransition] = useTransition();
  const boxRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => data.filter((k) => !off[k.kind]), [data, off]);
  // 글자 크기 눈금은 종류를 꺼도 그대로(끄고 켤 때 다른 낱말 크기가 출렁이지 않게).
  const [minC, maxC] = useMemo(() => {
    const cs = data.map((k) => k.people);
    return cs.length ? [Math.min(...cs), Math.max(...cs)] : [1, 1];
  }, [data]);
  const countByKind = useMemo(() => {
    const m = new Map<InterestKind, number>();
    for (const k of data) m.set(k.kind, (m.get(k.kind) ?? 0) + 1);
    return m;
  }, [data]);
  const topList = useMemo(() => [...visible].sort((a, b) => b.people - a.people || b.hits - a.hits).slice(0, 10), [visible]);
  const relatedIds = useMemo(() => new Set(related.map(idOf)), [related]);

  // 데이터가 0건이면 구름 칸이 없어 감시를 못 건다 - 0건 → 있음으로 바뀔 때 다시 건다.
  const hasData = data.length > 0;
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(([e]) => {
      const next = { w: e.contentRect.width, h: e.contentRect.height };
      // 창을 끌어 크기를 바꾸는 동안 매번 다시 배치하면 버벅인다 - 멈춘 뒤 한 번만.
      clearTimeout(timer);
      timer = setTimeout(() => setBox(next), 150);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, [hasData]);

  useEffect(() => {
    let alive = true;
    // 글꼴은 화면에 나온 글자 조각만 내려받는다. 구름 글자는 배치 전엔 화면에 없으므로
    // 재기 전에 그 글자들을 직접 불러 둔다(안 그러면 대체 글꼴 폭으로 재서 겹치거나 벌어진다).
    const text = visible.map((k) => `${k.label}${k.people}`).join("");
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    const ready = fonts
      ? Promise.all([fonts.load(`700 20px ${FONT}`, text), fonts.load(`800 40px ${FONT}`, text)]).then(
          () => fonts.ready,
          () => fonts.ready,
        )
      : Promise.resolve();
    ready.then(() => {
      if (alive) {
        setPos(computeLayout(visible, box.w, box.h, minC, maxC));
        setLaidOut(visible);
      }
    });
    return () => {
      alive = false;
    };
  }, [visible, box.w, box.h, minC, maxC]);

  // 빠르게 연달아 누르면 늦게 온 예전 응답이 지금 고른 것을 덮지 않게, 마지막 요청만 반영한다.
  const lastRequest = useRef(0);
  function pick(k: InterestKeyword | null) {
    const id = ++lastRequest.current;
    setSelected(k);
    setRelated([]);
    setError(null);
    if (!k) return;
    startTransition(async () => {
      try {
        const res = await loadInterestRelatedAction(days, k.kind, k.key);
        if (id === lastRequest.current) setRelated(res);
      } catch {
        if (id === lastRequest.current) {
          setRelated([]);
          setError("함께 본 키워드를 불러오지 못했어요.");
        }
      }
    });
  }

  function toggle(kind: InterestKind) {
    setOff((o) => {
      const next = { ...o, [kind]: !o[kind] };
      // 전부 끄면 빈 화면이 되므로 다시 다 켠다.
      return KIND_ORDER.every((k) => next[k]) ? {} : next;
    });
    pick(null);
  }

  if (data.length === 0) {
    return (
      <p className="rounded-xl border-[1.5px] border-dashed border-[#DDE1E6] p-9 text-center text-[13px] text-[#8B95A1]">
        이 기간에 쌓인 관심 기록이 없어요.
      </p>
    );
  }

  const selId = selected ? idOf(selected) : null;
  const omitted = laidOut === visible ? visible.filter((k) => !pos[idOf(k)]).length : 0;
  const topRelated = Math.max(1, ...related.map((r) => r.people));

  return (
    <div className="text-[#191F28]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {KIND_ORDER.map((kind) => {
            const m = KINDS[kind];
            const on = !off[kind];
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggle(kind)}
                className="flex items-center gap-[7px] rounded-full border px-[13px] py-[7px] text-sm"
                style={{ borderColor: on ? m.border : "#E5E8EB", background: on ? m.bg : "#fff", color: on ? m.deep : "#8B95A1" }}
              >
                <span className="size-2 rounded-full" style={{ background: on ? m.mid : "#C5CBD3" }} />
                <span className="font-semibold">{m.label}</span>
                <span className="tabular-nums opacity-80">{countByKind.get(kind) ?? 0}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs text-[#8B95A1]">
          글자 크기 = 관심 둔 사람 수 · 누르면 함께 본 키워드 · 검색어는 2명 이상만
          {omitted > 0 ? ` · ${omitted}개는 자리가 없어 생략` : ""}
        </span>
      </div>

      <div className="flex flex-wrap items-stretch gap-4">
        <section className="min-w-0 rounded-2xl border border-[#EDF0F3] bg-white p-3" style={{ flex: "999 1 560px" }}>
          <div ref={boxRef} onClick={() => pick(null)} className="relative overflow-hidden" style={{ height: HEIGHT }}>
            {visible.map((w) => {
              const id = idOf(w);
              const p = pos[id];
              if (!p) return null;
              const m = KINDS[w.kind];
              const big = (w.people - minC) / (maxC - minC || 1) > 0.3;
              // 고른 뒤 함께 본 목록이 오기 전에는 다 흐리게 두지 않는다(깜빡임 방지).
              const focus = !selId || selId === id || pending || relatedIds.has(id);
              return (
                <button
                  key={id}
                  type="button"
                  title={`${w.label} · ${m.label} · ${w.people}명 (${w.hits}건)`}
                  onClick={(e) => {
                    e.stopPropagation();
                    pick(selId === id ? null : w);
                  }}
                  onMouseEnter={() => setHover(id)}
                  onMouseLeave={() => setHover(null)}
                  className="absolute m-0 cursor-pointer rounded-md border-0 px-1 py-0.5 leading-none whitespace-nowrap"
                  style={{
                    left: p.x,
                    top: p.y,
                    fontSize: p.fs,
                    fontWeight: p.fs >= 34 ? 800 : 700,
                    color: big ? m.deep : m.mid,
                    opacity: focus ? 1 : 0.16,
                    background: selId === id ? m.bg : hover === id ? "#F3F5F8" : "transparent",
                    letterSpacing: "-0.02em",
                    transition: "left .5s cubic-bezier(.2,.8,.2,1), top .5s cubic-bezier(.2,.8,.2,1), opacity .2s, background .2s",
                  }}
                >
                  {w.label}
                  <sup className="ml-[3px] align-top font-semibold opacity-65" style={{ fontSize: p.cfs }}>
                    {w.people}
                  </sup>
                </button>
              );
            })}
          </div>
        </section>

        <aside
          className="flex max-w-full flex-col gap-[18px] rounded-2xl border border-[#EDF0F3] bg-white p-[22px]"
          style={{ flex: "1 1 300px" }}
        >
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold" style={{ color: KINDS[selected.kind].deep }}>
                    {KINDS[selected.kind].label}
                  </div>
                  <div className="mt-1 text-2xl font-bold tracking-tight break-keep">{selected.label}</div>
                  <div className="mt-1 text-[13px] text-[#8B95A1]">
                    {selected.people}명 · {selected.hits}건{pending || error ? "" : ` · 함께 본 키워드 ${related.length}개`}
                  </div>
                </div>
                <button type="button" onClick={() => pick(null)} aria-label="닫기" className="rounded-full p-1 text-[#8B95A1] hover:bg-[#F3F5F8]">
                  <X className="size-5" />
                </button>
              </div>
              <div className="text-[13px] font-semibold text-[#4E5968]">함께 본 키워드</div>
              {pending ? (
                <div className="flex h-40 items-center justify-center text-[#B0B8C1]">
                  <Loader2 className="size-6 animate-spin" />
                </div>
              ) : error ? (
                <p className="text-[13px] text-[#E5432A]">{error}</p>
              ) : related.length === 0 ? (
                <p className="text-[13px] text-[#8B95A1]">함께 관심 둔 다른 것이 아직 없어요.</p>
              ) : (
                <div className="flex max-h-[460px] flex-col gap-1 overflow-y-auto">
                  {related.map((r) => {
                    const m = KINDS[r.kind];
                    // 목록의 낱말이 구름에 있으면 눌러서 그 낱말로 옮겨 간다.
                    const inCloud = data.find((d) => idOf(d) === idOf(r));
                    return (
                      <button
                        key={idOf(r)}
                        type="button"
                        onClick={() => {
                          if (!inCloud) return;
                          // 꺼 둔 종류의 낱말이면 그 종류를 다시 켠다(구름에 없는데 패널만 바뀌지 않게).
                          if (off[inCloud.kind]) setOff((o) => ({ ...o, [inCloud.kind]: false }));
                          pick(inCloud);
                        }}
                        disabled={!inCloud}
                        className="grid grid-cols-[52px_minmax(0,1fr)_36px] items-center gap-2.5 rounded-lg px-1.5 py-2 text-left enabled:hover:bg-[#F7F8FA]"
                      >
                        <span className="flex items-center gap-1.5 text-xs text-[#8B95A1]">
                          <span className="size-[7px] rounded-full" style={{ background: m.mid }} />
                          {m.label}
                        </span>
                        <span className="flex min-w-0 flex-col gap-[5px]">
                          <span className="truncate text-sm text-[#191F28]">{r.label}</span>
                          <span className="h-1 overflow-hidden rounded-sm bg-[#F0F2F5]">
                            <span className="block h-full rounded-sm" style={{ width: `${Math.round((r.people / topRelated) * 100)}%`, background: m.mid }} />
                          </span>
                        </span>
                        <span className="text-right text-[13px] text-[#4E5968] tabular-nums">{r.people}명</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="text-[13px] font-semibold text-[#4E5968]">많이 찾은 키워드</div>
              <div className="flex flex-col gap-0.5">
                {topList.map((t, i) => (
                  <button
                    key={idOf(t)}
                    type="button"
                    onClick={() => pick(t)}
                    className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-lg px-1.5 py-[9px] text-left hover:bg-[#F7F8FA]"
                  >
                    <span className="text-[13px] text-[#B0B8C1] tabular-nums">{i + 1}</span>
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-[7px] shrink-0 rounded-full" style={{ background: KINDS[t.kind].mid }} />
                      <span className="truncate text-sm">{t.label}</span>
                    </span>
                    <span className="text-[13px] text-[#4E5968] tabular-nums">{t.people}명</span>
                  </button>
                ))}
              </div>
              <div className="mt-auto text-xs text-[#8B95A1]">단어를 누르면 함께 본 키워드가 여기 보여요</div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
