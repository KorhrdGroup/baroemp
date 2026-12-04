import {
  Baby,
  Briefcase,
  CookingPot,
  HandHeart,
  type LucideIcon,
  Monitor,
  ShieldCheck,
  SprayCan,
  Stethoscope,
  Truck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { pinPay, type JobMapJob } from "./job-map-types";

/*
  지도 위 핀 모양 — 지우님 확정안(12/4) C 지도(당근 동네지도식)를 따른다.
  - 공고 하나: 흰 동그라미에 직종 그림, 위에 흰 알약 말풍선(급여 종류는 옅게 · 금액은 굵게). 고르면 파랗게.
  - 여러 건: 흰 동그라미 "○건". 누르면 그 자리로 확대한다.
*/

const TONE: Record<string, { color: string; Icon: LucideIcon }> = {
  care_worker: { color: "#EC5A7B", Icon: HandHeart },
  social_worker: { color: "#D9537A", Icon: Users },
  logistics_driver: { color: "#B5760F", Icon: Truck },
  office_admin: { color: "#8758EC", Icon: Monitor },
  facility_cleaning: { color: "#109C94", Icon: SprayCan },
  cook: { color: "#F07F1A", Icon: CookingPot },
  security: { color: "#5B6B8A", Icon: ShieldCheck },
  nurse_assistant: { color: "#2D9A5F", Icon: Stethoscope },
  childcare: { color: "#E0882F", Icon: Baby },
};
const ETC = { color: "#78818F", Icon: Briefcase };

/** 직종 코드(워크넷 6자리) → 묶음 색 · 그림. 묶음 앞자리 중 가장 길게 맞는 것을 고른다. */
export function toneFor(jobCategory: string | null | undefined): { color: string; Icon: LucideIcon } {
  if (!jobCategory) return ETC;
  let best: { key: string; len: number } | null = null;
  for (const g of JOB_CATEGORY_GROUPS) {
    for (const p of g.prefixes) {
      if (jobCategory.startsWith(p) && (!best || p.length > best.len)) best = { key: g.key, len: p.length };
    }
  }
  return (best && TONE[best.key]) ?? ETC;
}

const SHADOW = "shadow-[0_1px_4px_rgba(0,0,0,0.28)]";

export function JobPin({ job, selected }: { job: JobMapJob; selected: boolean }) {
  const pay = pinPay(job);
  const { color, Icon } = toneFor(job.jobCategory);
  return (
    <span className="relative flex flex-col items-center">
      {pay && (
        <span
          className={cn(
            "mb-1 flex h-8 items-center gap-1 rounded-full px-3 text-body-3 whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.18)]",
            selected ? "bg-baro-blue text-white" : "bg-white text-slate-900",
          )}
        >
          <span className={cn("font-medium", selected ? "text-white/85" : "text-slate-600")}>{pay[0]}</span>
          <span className="font-semibold">{pay[1]}</span>
        </span>
      )}
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-full border-2 transition-transform duration-150",
          SHADOW,
          selected ? "scale-110 border-white bg-baro-blue text-white" : "border-white bg-white",
        )}
        style={selected ? undefined : { color }}
      >
        <Icon className="size-5" strokeWidth={2.4} aria-hidden />
      </span>
    </span>
  );
}

/** 12,345 → "1.2만", 3,456 → "3,456" */
function shortCount(n: number): string {
  if (n >= 10000) return `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;
  return n.toLocaleString("ko-KR");
}

export function ClusterPin({ count }: { count: number }) {
  return (
    <span
      className={cn(
        "flex h-9 min-w-9 items-center justify-center rounded-full bg-white px-3 text-body-3 font-semibold whitespace-nowrap text-slate-900",
        SHADOW,
        count >= 100 && "h-11 px-4 text-body-2",
      )}
    >
      {shortCount(count)}건
    </span>
  );
}

/** 내 위치: 파란 점 + 옅은 둘레. */
export function MyLocationDot() {
  return (
    <span className="relative flex size-6 items-center justify-center">
      <span className="absolute inset-0 rounded-full bg-baro-blue/20" />
      <span className="size-3.5 rounded-full border-2 border-white bg-baro-blue shadow" />
    </span>
  );
}
