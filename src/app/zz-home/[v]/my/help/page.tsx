import { notFound } from "next/navigation";
import { HelpScreen } from "../../../help";

/** 확정안 고객센터(12/8). 마이 내 계정에서 온다. 회원만. */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <HelpScreen />;
}
