import { notFound } from "next/navigation";
import { SupportDetail } from "../../../support";

/** 확정안 지원제도 상세(12/7). */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string; id: string }>; searchParams: Promise<{ who?: string }> }) {
  const { v, id } = await params;
  if (v !== "final") notFound();
  return <SupportDetail id={id} isNew={(await searchParams).who === "new"} />;
}
