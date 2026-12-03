import { AlertTriangle, Clock, DoorOpen, Search, Target, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { Severity, SummaryCandidate, SummaryIcon } from "@/lib/stats/sentences";
import { cn } from "@/lib/utils";

const ICONS: Record<SummaryIcon, LucideIcon> = {
  up: TrendingUp,
  down: TrendingDown,
  alert: AlertTriangle,
  target: Target,
  clock: Clock,
  search: Search,
  exit: DoorOpen,
};

const DEFAULT_ICON: Record<Severity, SummaryIcon> = {
  bad: "alert",
  opportunity: "target",
  good: "up",
  neutral: "search",
};

const ICON_COLOR: Record<Severity, string> = {
  bad: "text-rose-600",
  opportunity: "text-brand-blue-600",
  good: "text-emerald-600",
  neutral: "text-slate-400",
};

/** 탭 맨 위 요약. 문장이 숫자보다 먼저 보이게 한다. */
export function SummaryBox({ title, items }: { title: string; items: SummaryCandidate[] }) {
  if (items.length === 0) return null;
  return (
    <section className="rounded-xl bg-slate-100/80 px-5 py-4">
      <p className="text-label-2 font-medium text-slate-500">{title}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {items.map((item) => {
          const Icon = ICONS[item.icon ?? DEFAULT_ICON[item.severity]];
          return (
            <li key={item.text} className="flex items-start gap-2 text-body-2 break-keep text-slate-800">
              <Icon className={cn("mt-1 size-4 shrink-0", ICON_COLOR[item.severity])} />
              <span>{item.text}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
