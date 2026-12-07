import { notFound } from "next/navigation";
import { CoverLetterEdit } from "../../../cover-letter";

/** 확정안 자기소개서(12/7). */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return <CoverLetterEdit />;
}
