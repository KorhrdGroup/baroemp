import { notFound } from "next/navigation";
import { AssessmentHome } from "../../assessment";
import { loadTownJobs } from "../../data";
import { GuestMark } from "../../guest";

/** 확정안 직업진단(12/7). 로그인 전에도 해 볼 수 있다(웹사이트와 같게). 홈 · 마이의 /assessment 링크가 여기로. */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ who?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const isNew = (await searchParams).who === "new";
  return (
    <>
      <GuestMark v={v} isNew={isNew} />
      <AssessmentHome isNew={isNew} jobs={await loadTownJobs()} />
    </>
  );
}
