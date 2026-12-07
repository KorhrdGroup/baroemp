import { notFound } from "next/navigation";
import { MyPoints } from "../../../my";

/** 확정안 마이 · 교육포인트 내역(12/7). */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <MyPoints />;
}
