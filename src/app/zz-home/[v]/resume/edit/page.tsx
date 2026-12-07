import { notFound } from "next/navigation";
import { ResumeEdit } from "../../../resume";

/** 확정안 이력서 고치기(12/7). */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <ResumeEdit />;
}
