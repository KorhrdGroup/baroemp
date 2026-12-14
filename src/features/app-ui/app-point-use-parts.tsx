import { cn } from "@/lib/utils";
import { kstDotDate, POINT_USE_STATUS_LABELS, pointUseStatusNote, findUsePlace, type PointUseStatus } from "@/lib/points/use-places";

/*
  교육포인트 쓰기 조각(확정안 variant-b.tsx AmountTags · points-use.tsx RequestCard, 12/9). 훅이 없어 서버 화면(내 교육포인트)과
  client 화면(쓰기 화면 · 홈 쓰는 곳 시트)이 함께 쓴다.
*/

const n = (v: number) => v.toLocaleString("ko-KR");

/** 쓰는 곳마다 고를 수 있는 금액을 작은 태그로(확정안 12/7 "태그 같은 걸로"). amounts 는 만P */
export function UseAmountTags({ amounts, className }: { amounts: readonly number[]; className?: string }) {
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {amounts.map((v) => (
        <span key={v} className="rounded-md bg-baro-field px-2 py-0.5 text-body-3 font-semibold text-slate-700">
          {v}만P
        </span>
      ))}
    </span>
  );
}

/** 사용 신청 한 건(확정안 RequestCard): 다 쓴 화면과 내 교육포인트 "사용 신청" 목록이 함께 쓴다. 상태가 바뀌면 제목 · 설명도 그에 맞게 */
export function AppPointRequestCard({
  request,
  className,
}: {
  /** certNames: 자격증 발급비일 때 고른 자격증들(12/10, 최대 10개) */
  request: { place: string; amount: number; status: PointUseStatus; createdAt: string; certNames?: string[] };
  className?: string;
}) {
  const place = findUsePlace(request.place);
  const title = request.status === "requested" ? "사용 신청" : POINT_USE_STATUS_LABELS[request.status];
  return (
    <div className={cn("rounded-card border border-border bg-white p-5", className)}>
      <p className="text-body-2 text-slate-600">
        {place ? `${place.org} · ${place.label}` : "교육포인트 사용"}
      </p>
      {request.certNames && request.certNames.length > 0 && (
        <p className="mt-0.5 text-body-1 font-semibold break-keep text-slate-900">{request.certNames.join(", ")}</p>
      )}
      <p className={cn("mt-1 text-title-2 font-bold", request.status === "requested" || request.status === "used" ? "text-slate-900" : "text-slate-500")}>
        <span className="whitespace-nowrap">{n(request.amount)}P</span> {title}
      </p>
      <p className="mt-2 text-body-2 break-keep text-slate-600">
        {kstDotDate(request.createdAt)} 신청 · {pointUseStatusNote(request.status)}
      </p>
    </div>
  );
}
