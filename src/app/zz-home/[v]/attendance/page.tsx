import { notFound } from "next/navigation";
import { Attendance } from "../../attendance";

/** 확정안 출석 체크(12/7). 홈 출석 단추(출석한 뒤) · 마이 교육포인트 칸에서 온다. 회원만. */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <Attendance />;
}
