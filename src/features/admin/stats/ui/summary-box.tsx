import type { Severity, SummaryCandidate } from "@/lib/stats/sentences";
import { cn } from "@/lib/utils";

/** 칸 위 꼬리표: 무엇을 알려 주는 문장인지 */
const TAG: Record<Severity, string> = {
  bad: "지금 볼 것",
  opportunity: "영업 기회",
  good: "좋아졌어요",
  neutral: "참고",
};

const BADGE: Record<Severity, { mark: string; className: string }> = {
  bad: { mark: "!", className: "bg-[#FF5A3C] text-white" },
  opportunity: { mark: "◎", className: "bg-[#EEF4FF] text-[#2563EB]" },
  good: { mark: "↑", className: "bg-[#E7F8EF] text-[#0F9D58]" },
  neutral: { mark: "i", className: "bg-[#F2F4F6] text-[#6B7684]" },
};

const TAG_COLOR: Record<Severity, string> = {
  bad: "text-[#E5432A]",
  opportunity: "text-[#2563EB]",
  good: "text-[#0F9D58]",
  neutral: "text-[#6B7684]",
};

/** 탭 맨 위 요약. 문장이 숫자보다 먼저 보이게, 한 문장씩 칸으로 나눈다. 나쁜 소식은 붉은 칸. */
export function SummaryBox({ title, items }: { title: string; items: SummaryCandidate[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
      {items.map((item) => {
        const bad = item.severity === "bad";
        const badge = BADGE[item.severity];
        return (
          <div
            key={item.text}
            className={cn(
              "flex gap-3 rounded-[14px] border px-[18px] py-4",
              bad ? "border-[#FFD9D2] bg-[#FFF4F2]" : "border-[#ECEEF1] bg-white",
            )}
          >
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg text-sm font-bold", badge.className)}>
              {badge.mark}
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className={cn("text-xs font-bold", TAG_COLOR[item.severity])}>{TAG[item.severity]}</span>
              <span className="text-sm leading-normal break-keep text-[#191F28]">{item.text}</span>
            </span>
          </div>
        );
      })}
    </section>
  );
}
