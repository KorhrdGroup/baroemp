import { notFound } from "next/navigation";
import { zzUrl } from "../../categories";
import { CITY, DISTRICTS, loadTownJobs } from "../../data";
import { ListA, ListB, ListC, ListFinal } from "../../lists";
import { GuestMark } from "../../guest";
import { RememberVariant } from "../../remember";

const LISTS: Record<string, typeof ListA> = { a: ListA, b: ListB, c: ListC, final: ListFinal };

export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ who?: string }> }) {
  const { v } = await params;
  const isNew = (await searchParams).who === "new";
  const List = LISTS[v];
  if (!List) notFound();
  return (
    <>
      <RememberVariant path={zzUrl(v, isNew)} />
      <GuestMark v={v} isNew={isNew} />
      <List isNew={isNew} jobs={await loadTownJobs()} city={CITY} districts={DISTRICTS} />
    </>
  );
}
