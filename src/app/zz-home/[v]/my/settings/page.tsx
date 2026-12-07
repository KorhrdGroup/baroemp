import { notFound } from "next/navigation";
import { Settings } from "../../../my";

/** 확정안 설정(12/7). 마이 머리줄 톱니에서 온다. 회원만. */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <Settings />;
}
