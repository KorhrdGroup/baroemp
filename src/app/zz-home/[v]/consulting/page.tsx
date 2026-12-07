import { notFound } from "next/navigation";
import { Consulting } from "../../consulting";
import { GuestMark } from "../../guest";

/** 확정안 1:1 취업컨설팅 신청(12/7). 홈 상담 카드 · 직업진단 결과(준비하러 가기 · 상담 받기)가 여기로. 로그인 전에도 신청할 수 있다. */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ who?: string; about?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const sp = await searchParams;
  const isNew = sp.who === "new";
  return (
    <>
      <GuestMark v={v} isNew={isNew} />
      <Consulting isNew={isNew} about={sp.about} />
    </>
  );
}
