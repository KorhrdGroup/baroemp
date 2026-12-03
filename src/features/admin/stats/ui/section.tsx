import { AlertTriangle, ChevronDown, Info } from "lucide-react";
import type { MetricResult } from "@/lib/stats/metrics";
import { isSmallSample } from "@/lib/stats/judge";
import { Card } from "./kit";

/**
 * 카드 틀. 제목 + 한 줄 설명 + 내용.
 * 집계 실패 · 표본 부족 · 접기 같은 공통 처리도 여기 모은다.
 */

/**
 * 집계를 못 불러왔을 때. 빈 차트를 그리면 "이용이 0이었다"로 읽혀서
 * 데이터가 없는 것과 못 불러온 것이 구분되지 않는다.
 */
export function LoadError({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-label-1 text-amber-700">
      <AlertTriangle className="size-4 shrink-0" />
      집계를 불러오지 못했습니다 — {message}
    </div>
  );
}

export function StatSection({
  title,
  caption,
  meta,
  className,
  children,
}: {
  title: string;
  caption?: string;
  meta?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card title={title} desc={caption} meta={meta} className={className}>
      <div>{children}</div>
    </Card>
  );
}

/** 카드 내용: 성공이면 그리고, 실패면 그 카드만 안내를 띄운다. */
export function MetricBlock<T>({
  result,
  children,
}: {
  result: MetricResult<T>;
  children: (data: T) => React.ReactNode;
}) {
  if (!result.ok) return <LoadError message={result.error} />;
  return <>{children(result.data)}</>;
}

/** 비율의 바탕이 적을 때 한 줄 안내. 충분하면 아무것도 안 그린다. */
export function SmallSampleNote({ n }: { n: number }) {
  if (!isSmallSample(n)) return null;
  return (
    <p className="mt-3 flex items-center gap-1.5 text-xs text-[#8B95A1]">
      <Info className="size-3.5 shrink-0" />
      아직 사람이 적어(10명 미만) 비율이 크게 흔들려요
    </p>
  );
}

/** "자세히 보기" — 경영진은 위쪽만, 실무자는 펼쳐서 본다. 자바스크립트 없이 열고 닫힌다. */
export function DetailsFold({ label = "자세히 보기", children }: { label?: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-[14px] border border-[#ECEEF1] bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between px-[22px] py-4 text-sm text-[#4E5968] hover:text-[#191F28] [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 rounded-b-[14px] border-t border-[#ECEEF1] bg-[#F6F7F9] p-4">{children}</div>
    </details>
  );
}
