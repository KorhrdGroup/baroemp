import { notFound } from "next/navigation";
import { PointsUseScreen } from "../../../../my";

/** 확정안 교육포인트 쓰기(12/7). place=cert|credit 이면 쓰는 곳을 고른 채로 연다(홈 쓰는 곳 시트에서). */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ place?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <PointsUseScreen start={(await searchParams).place} />;
}
