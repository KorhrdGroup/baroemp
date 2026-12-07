import { notFound } from "next/navigation";
import { loadTownJobs } from "../../data";
import { GuestMark } from "../../guest";
import { Onboarding } from "../../onboarding";

/** 확정안 첫 설정: 희망 지역 · 직종 고르기(12/7). 로그인 전 홈의 "희망 지역 · 직종 고르기"와 마이의 "바꾸기"가 여기로. */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ who?: string; from?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const sp = await searchParams;
  const fromMy = sp.from === "my";
  return (
    <>
      {!fromMy && <GuestMark v={v} isNew={sp.who === "new"} />}
      <Onboarding jobs={await loadTownJobs()} fromMy={fromMy} />
    </>
  );
}
