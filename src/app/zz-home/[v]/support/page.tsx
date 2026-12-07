import { notFound } from "next/navigation";
import { GuestMark } from "../../guest";
import { RememberVariant } from "../../remember";
import { SupportHome } from "../../support";

/** 확정안 지원금 탭(12/7). A · B · C 에는 없다. */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ who?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const isNew = (await searchParams).who === "new";
  return (
    <>
      <RememberVariant path={`/zz-home/final/support${isNew ? "?who=new" : ""}`} />
      <GuestMark v={v} isNew={isNew} />
      <SupportHome isNew={isNew} />
    </>
  );
}
