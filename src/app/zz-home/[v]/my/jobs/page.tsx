import { notFound } from "next/navigation";
import { loadMatchedJobs, loadTownJobs } from "../../../data";
import { MyJobs } from "../../../my";

/** 확정안 마이 · 찜 · 지원 · 최근 본 공고(12/7). 찜 · 지원 번호는 브라우저에 있어, 시안이 쓰는 공고(동네 · 맞춤)를 함께 넘긴다. */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const [town, matched] = await Promise.all([loadTownJobs(), loadMatchedJobs()]);
  const jobs = [...matched, ...town.filter((t) => !matched.some((m) => m.id === t.id))];
  return <MyJobs jobs={jobs} tab={(await searchParams).tab ?? "saved"} />;
}
