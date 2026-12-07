import { notFound } from "next/navigation";
import { AccountScreen } from "../../../my";

/** 확정안 내 정보(12/7). 마이 내 계정 · 설정에서 온다. withdraw=1 이면 탈퇴 시트를 연 채로. 회원만. */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ withdraw?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <AccountScreen withdraw={(await searchParams).withdraw === "1"} />;
}
