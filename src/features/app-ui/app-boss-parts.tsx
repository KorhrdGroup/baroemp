import type { ComponentType, ReactNode } from "react";
import { Briefcase, Check } from "lucide-react";
import { cn } from "@/lib/utils";

/*
  앱 사장님 화면 공용 조각(확정안 boss.tsx Head · Empty · Field · Chips · INPUT, 12/10 이식).
  "use client" 를 붙이지 않아 서버 화면(홈 · 알림 · 완료)과 브라우저 화면(공고 관리 · 지원자 · 더보기 · 공고 올리기)이 함께 쓴다.
  모양만 있고 데이터 · 저장은 없다 — 디자인이 바뀌면 이 파일과 app-boss-*.tsx 만 바꾼다.
  큰 글씨: 확정안 [html[data-zz-big]_&] → 운영 [html[data-ah-big]_&], zz-tight → ah-tight.
*/

type Icon = ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;

/** 탭 첫 화면 머리(확정안 Head): 위로 밀어도 남고, 앱 위쪽 줄이 비워 둔 상태바 자리를 같은 회색으로 덮는다(앱 마이 머리와 같은 방식) */
export function BossHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
      <div className="flex h-16 items-center justify-between pr-2 pl-5">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">{title}</h1>
        {right}
      </div>
    </header>
  );
}

/** 빈 화면(확정안 Empty) */
export function BossEmpty({ title, desc, action, icon: IconC = Briefcase }: { title: string; desc: string; action?: ReactNode; icon?: Icon }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <IconC className="size-12 text-slate-300" strokeWidth={1.6} aria-hidden />
      <p className="mt-4 text-body-1 font-semibold text-slate-700">{title}</p>
      <p className="mt-1 text-body-2 break-keep text-slate-500">{desc}</p>
      {action}
    </div>
  );
}

export const BOSS_INPUT =
  "h-13 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400 focus:border-baro-blue focus:outline-none";
export const BOSS_AREA =
  "min-h-28 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400 focus:border-baro-blue focus:outline-none";

/** 칸 이름 + 칸(확정안 Field). error 는 칸 아래 빨간 글씨 */
export function BossField({ label, optional = false, error, children }: { label: string; optional?: boolean; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-body-2 font-semibold text-slate-800">
        {label}
        {optional && <span className="ml-1 font-medium text-slate-500">(선택)</span>}
      </span>
      {children}
      {error && <span className="mt-1.5 block text-body-2 font-semibold break-keep text-rose-600">{error}</span>}
    </label>
  );
}

/** 고르는 알약(확정안 chip) */
export const bossChip = (on: boolean) =>
  cn(
    "flex h-11 items-center gap-1.5 rounded-full border px-4 text-body-2 font-semibold",
    on ? "border-baro-blue bg-blue-50 text-baro-blue" : "border-slate-300 bg-white text-slate-700",
  );

/** 알약 하나 고르기(확정안 Chips) */
export function BossChips({
  label,
  options,
  value,
  onChange,
  error,
  children,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  error?: string;
  /** 알약 줄 아래에 붙는 것(직접 적기 칸 등) */
  children?: ReactNode;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-body-2 font-semibold text-slate-800">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)} className={bossChip(value === o.id)}>
            {value === o.id && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
            {o.label}
          </button>
        ))}
      </div>
      {children}
      {error && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{error}</p>}
    </fieldset>
  );
}

/** 한 번 더 묻는 칸(확정안 마감하기 · 합격 · 다시 확인). 단추 둘: 그만두기 · 하기 */
export function BossConfirm({
  title,
  desc,
  confirmLabel,
  confirmClass = "bg-rose-600",
  tone = "rose",
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  desc?: string;
  confirmLabel: string;
  confirmClass?: string;
  /** 바탕: rose(마감하기) · white(지원자 칸 안) · field(사업자 다시 확인) */
  tone?: "rose" | "white" | "field";
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className={cn("rounded-xl", tone === "rose" ? "bg-rose-50 px-4 py-3" : tone === "white" ? "bg-white p-4" : "bg-baro-field p-4")}>
      <p className={cn("break-keep text-slate-900", tone === "rose" ? "text-body-2 font-semibold" : "text-body-1 font-semibold")}>{title}</p>
      {desc && <p className="mt-1 text-body-2 break-keep text-slate-600">{desc}</p>}
      <div className={cn("grid grid-cols-2 gap-2", tone === "rose" ? "mt-3" : "mt-4")}>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className={cn("h-12 rounded-xl text-body-1 font-medium text-slate-800", tone === "field" ? "bg-white font-semibold" : "border border-slate-300 bg-white")}
        >
          그만두기
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          aria-busy={busy}
          className={cn("h-12 rounded-xl text-body-1 font-semibold text-white", confirmClass, busy && "opacity-60")}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

/** 바닥에 붙는 단추 줄(확정안 sticky bottom). 아래 탭이 없는 화면에서 쓴다 */
export function BossBottomBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("sticky bottom-0 bg-white px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]", className)}>{children}</div>
  );
}

/** 화면 바탕(확정안 BossApp 바깥 판): 가운데 max-w-xl, 탭 화면은 연회색 · 하위 화면은 흰 바탕. 큰 글씨 여백 줄이기(ah-tight) */
export function BossScreen({ white = false, className, children }: { white?: boolean; className?: string; children: ReactNode }) {
  return <div className={cn("ah-tight mx-auto min-h-dvh max-w-xl", white ? "flex flex-col bg-white" : "bg-baro-field", className)}>{children}</div>;
}
