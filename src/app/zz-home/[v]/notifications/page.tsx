import { notFound } from "next/navigation";
import { loadMatchedJobs, loadTownJobs } from "../../data";
import { Notifications } from "../../notifications";

/** 확정안 알림함(12/7). 홈 종 · 마이 알림 칸에서 온다. 새 공고 · 마감 알림은 희망 조건으로 거른 실제 공고. */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const [town, matched] = await Promise.all([loadTownJobs(), loadMatchedJobs()]);
  return <Notifications jobs={[...matched, ...town.filter((t) => !matched.some((m) => m.id === t.id))]} />;
}
