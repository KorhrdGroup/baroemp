import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { isUsePlaceId, type UsePlaceId } from "@/lib/points/use-places";
import { getPointsBadge } from "@/services/points.service";
import { isPlaceOpen, isCreditUseOff, listMyPointUseRequests } from "@/services/point-use.service";
import { AppPointsUse } from "@/features/app-ui/app-points-use";
import { AppScreenHeader } from "@/features/app-ui/app-screen-header";

export const metadata: Metadata = { title: "교육포인트 쓰기 | 한평생 바로취업" };

/**
 * 앱 교육포인트 쓰기(확정안 points-use.tsx, 12/9 1단계). 쓰는 곳 → 금액 → 제3자 제공 동의 → 신청(포인트 잠금 + 관리자 상담 신청).
 * - 앱 전용: 웹으로 열면 내 교육포인트로(웹은 "곧 열려요" 그대로). 교육포인트를 꺼 두었으면(POINTS_HIDDEN) 마이로.
 * - 포인트 휴대폰 인증 전이면 인증 카드가 맨 위에 있는 내 교육포인트로 보낸다(인증한 번호로 상담 연락이 간다).
 * - ?start=cert|credit (시안 ?place= 도): 그 곳을 고른 채 금액 단계부터(홈 쓰는 곳 시트 "쓰기"). 쓸 수 없는 곳이면 고르기부터.
 */
export default async function PointsUsePage({ searchParams }: { searchParams: Promise<{ start?: string | string[]; place?: string | string[] }> }) {
  const user = await requireUser("/mypage/points/use");
  if (!(await pointsVisible())) redirect("/mypage");
  if (!(await isAppRequest())) redirect("/mypage/points");

  const [badge, requests, sp] = await Promise.all([getPointsBadge(user.id), listMyPointUseRequests(user.id, 100), searchParams]);
  if (badge && !badge.verified) redirect("/mypage/points");
  if (!badge) {
    return (
      <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
        <AppScreenHeader label="뒤로" fallback="/mypage/points" />
        <p className="mx-5 rounded-card bg-white p-5 text-body-1 break-keep text-slate-700">교육포인트를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
      </div>
    );
  }

  const raw = [sp.start, sp.place].flat().find((v) => typeof v === "string" && isUsePlaceId(v));
  const start: UsePlaceId | undefined = raw && isUsePlaceId(raw) && isPlaceOpen(raw) ? raw : undefined;
  // 처리 전 신청 수(쓰는 곳마다) — 막지 않고 안내만 한다(12/10 사용자: 신청 중이어도 또 쓸 수 있게)
  const openCounts: Partial<Record<UsePlaceId, number>> = {};
  for (const r of requests) if (r.status === "requested") openCounts[r.place] = (openCounts[r.place] ?? 0) + 1;

  return <AppPointsUse key={start ?? "place"} balance={badge.balance} start={start} creditOff={isCreditUseOff()} openCounts={openCounts} />;
}
