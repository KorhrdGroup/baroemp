import { cn } from "@/lib/utils";

/**
 * 통계 화면의 색 · 카드 · 작은 도형. 2026-12-03 디자인 시안(StatsDashboard) 기준.
 * C 는 style 로 쓰는 색 목록이다(className 에는 같은 색이 글자로 들어가 있어, 색을 바꾸면 둘 다 찾아 고친다).
 * 도형은 라이브러리 없이 div 로 그려 전부 서버에서 렌더된다.
 */
export const C = {
  blue: "#2563EB",
  blueD: "#1D4ED8",
  blueM: "#3B82F6",
  blueL: "#93B4F5",
  blueXL: "#C7D7FA",
  blueBg: "#EEF4FF",
  ink: "#191F28",
  sub: "#4E5968",
  muted: "#6B7684",
  faint: "#8B95A1",
  ghost: "#B0B8C1",
  line: "#ECEEF1",
  track: "#F2F4F6",
  panel: "#F7F8FA",
  red: "#E5432A",
  redBg: "#FFECE8",
  green: "#0F9D58",
  greenBg: "#E7F8EF",
  amber: "#F59E0B",
} as const;

/** 순서대로 진해지는 파랑(1등이 가장 진함). 넘치는 항목은 마지막 색. */
/** 5번째까지 파랑, 6번째(보통 "기타")는 회색. 빈 칸 색(track)과 헷갈리지 않게 진한 회색을 쓴다. */
export const PALETTE = [C.blueD, C.blueM, C.blueL, C.blueXL, "#DDE7FB", "#C9CFD8"];
export const paletteAt = (i: number) => PALETTE[Math.min(i, PALETTE.length - 1)];
/** 바탕이 밝은 칸에는 진한 글자 */
export const paletteText = (i: number) => (i < 2 ? "#fff" : "#1E3A8A");

/** 12345 → "12,345" */
export const fmt = (n: number) => n.toLocaleString("ko-KR");

/** 앞 n-1 개만 두고 나머지는 "기타"로 묶는다(색이 모자라 회색 칸이 빈 칸처럼 보이지 않게). */
export function topWithOther(rows: { label: string; count: number }[], n = 6): { label: string; count: number }[] {
  if (rows.length <= n) return rows;
  const head = rows.slice(0, n - 1);
  const rest = rows.slice(n - 1).reduce((s, r) => s + r.count, 0);
  return [...head, { label: `기타 ${rows.length - n + 1}개`, count: rest }];
}

export function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** 흰 카드. 제목 · 설명 · 오른쪽 메타 + 내용. */
export function Card({
  title,
  desc,
  meta,
  children,
  className,
}: {
  title?: string;
  desc?: string;
  meta?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-[18px] rounded-2xl border border-[#ECEEF1] bg-white p-6", className)}>
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-[17px] font-bold text-[#191F28]">{title}</h3>
            {desc && <span className="text-[13px] break-keep text-[#6B7684]">{desc}</span>}
          </div>
          {meta && <span className="text-xs text-[#8B95A1]">{meta}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** 카드 안 회색 칸 */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-1.5 rounded-xl bg-[#F7F8FA] p-[18px]", className)}>{children}</div>;
}

/** 카드 안 한 줄 해석. 숫자를 읽는 법을 문장으로 붙인다. */
export function Insight({ tone = "blue", children }: { tone?: "blue" | "red" | "amber"; children: React.ReactNode }) {
  const t = { blue: "bg-[#EEF4FF] text-[#1D4ED8]", red: "bg-[#FFF4F2] text-[#B42318]", amber: "bg-[#FFF8E6] text-[#9A5B00]" }[tone];
  return <div className={cn("rounded-[10px] px-3.5 py-3 text-[13px] leading-normal break-keep", t)}>{children}</div>;
}

/** 도넛 비율 */
export function Ring({ value, label, size = 150 }: { value: number; label: string; size?: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, background: `conic-gradient(${C.blue} 0 ${v}%, #EEF0F3 ${v}% 100%)` }}
    >
      <div
        className="flex flex-col items-center justify-center rounded-full bg-white"
        style={{ width: size - 32, height: size - 32 }}
      >
        <span className="text-[32px] font-bold tracking-tight text-[#191F28]">
          {value}
          <span className="text-[15px]">%</span>
        </span>
        <span className="text-xs text-[#6B7684]">{label}</span>
      </div>
    </div>
  );
}

/** 큰 숫자 하나 (라벨 · 값 · 단위 · 아래 한 줄) */
export function BigStat({
  label,
  value,
  unit,
  note,
  color = C.ink,
  noteColor = C.faint,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  note?: string;
  color?: string;
  noteColor?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-[#6B7684]">{label}</span>
      <span className="text-[28px] font-bold" style={{ color }}>
        {typeof value === "number" ? fmt(value) : value}
        {unit && <span className="text-[13px] font-medium text-[#8B95A1]"> {unit}</span>}
      </span>
      {note && (
        <span className="text-xs" style={{ color: noteColor }}>
          {note}
        </span>
      )}
    </div>
  );
}

/** 한 막대에 나눠 담기 */
export function StackBar({
  parts,
  height = 40,
}: {
  parts: { n: number; bg: string; fg?: string; label?: string }[];
  height?: number;
}) {
  return (
    <div className="flex gap-0.5 overflow-hidden rounded-[10px]" style={{ height }}>
      {parts
        .filter((p) => p.n > 0)
        .map((p, i) => (
          <div
            key={i}
            className="grid place-items-center overflow-hidden text-xs font-bold whitespace-nowrap"
            style={{ flex: p.n, background: p.bg, color: p.fg ?? "#fff" }}
          >
            {p.label}
          </div>
        ))}
    </div>
  );
}

/** 색 점 · 이름 · 수 · 비율 목록 */
export function Legend({
  items,
}: {
  items: { name: string; n: number; share: string; bg: string; mono?: boolean }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((i) => (
        <div key={i.name} className="grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-2.5 text-[13px]">
          <span
            className="size-2.5 rounded-[3px]"
            style={{ background: i.n ? i.bg : "transparent", border: i.n ? "none" : "1px dashed #C9CFD8" }}
          />
          <span
            title={i.name}
            className={cn("truncate", i.mono && "font-mono text-xs")}
            style={{ color: i.n ? C.ink : C.ghost }}
          >
            {i.name}
          </span>
          <span className="tabular-nums">
            <b>{fmt(i.n)}</b>
            <span className="text-[#8B95A1]"> · {i.share}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** 빈 상태. "0이었다"와 구분되게 점선 상자로. */
export function EmptyBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border-[1.5px] border-dashed border-[#DDE1E6] p-9 text-center text-[13px] text-[#8B95A1]">
      {children}
    </div>
  );
}

/** 사람(건) 수만큼 점. 많으면 max 개까지만 그리고 나머지는 숫자로 읽는다. */
export function Dots({
  n,
  filled = n,
  max = 20,
  size = 16,
  emptyStyle = "outline",
}: {
  n: number;
  filled?: number;
  max?: number;
  size?: number;
  emptyStyle?: "outline" | "dashed";
}) {
  const shown = Math.min(n, max);
  // 많아서 비율로 줄여도, 1명이라도 있으면 점 하나는 칠한다.
  // 반대로 한 명이라도 덜 했으면 마지막 점은 비운다("전원 완료"로 보이지 않게).
  const scaled = Math.max(filled > 0 ? 1 : 0, Math.round((filled / n) * max));
  const shownFilled = n > max ? (filled < n ? Math.min(scaled, max - 1) : max) : filled;
  return (
    <span className="flex flex-wrap items-center gap-[3px]">
      {Array.from({ length: shown }, (_, i) => (
        <span
          key={i}
          className="rounded-full"
          style={{
            width: size,
            height: size,
            background: i < shownFilled ? C.blue : "transparent",
            border: i < shownFilled ? "none" : emptyStyle === "dashed" ? "2px dashed #FF8A75" : "1.5px solid #C9CFD8",
          }}
        />
      ))}
      {n > max && <span className="ml-1 text-xs text-[#8B95A1]">…</span>}
    </span>
  );
}

/** 1순위 · 2순위는 파랑, 나머지는 흐리게 쓰는 순번 (01, 02 …) */
export function RankNo({ i }: { i: number }) {
  return (
    <span className="text-[11px] font-bold" style={{ color: i < 2 ? C.blue : C.ghost }}>
      {String(i + 1).padStart(2, "0")}
    </span>
  );
}
