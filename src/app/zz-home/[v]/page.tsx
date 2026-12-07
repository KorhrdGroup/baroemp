import { notFound } from "next/navigation";
import { zzUrl } from "../categories";
import { CITY, DISTRICTS, loadMatchedJobs, loadTownJobs, nearFirst } from "../data";
import { GuestMark } from "../guest";
import { RememberVariant } from "../remember";
import { VariantA } from "../variant-a";
import { VariantB } from "../variant-b";
import { VariantC } from "../variant-c";

export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ who?: string }> }) {
  const { v } = await params;
  const isNew = (await searchParams).who === "new";
  return (
    <>
      <RememberVariant path={zzUrl(v, isNew)} home />
      <GuestMark v={v} isNew={isNew} />
      {await renderVariant(v, isNew)}
    </>
  );
}

async function renderVariant(v: string, isNew: boolean) {
  // 확정안(final, 12/4)은 A 홈에 B 의 오늘의 추천을 더한 것
  if (v === "a" || v === "final") {
    const [matched, jobs] = await Promise.all([loadMatchedJobs(), loadTownJobs()]);
    return <VariantA v={v} isNew={isNew} matched={matched} jobs={jobs} />;
  }
  if (v === "b") {
    const [matched, jobs] = await Promise.all([loadMatchedJobs(), loadTownJobs()]);
    // 집 근처 공고: 가까운 순으로, 근무시간이 적힌 것을 먼저(카드에 시간 줄이 비지 않게).
    const near = nearFirst(jobs).slice(0, 20);
    return <VariantB isNew={isNew} matched={matched} near={[...near.filter((j) => j.hours), ...near.filter((j) => !j.hours)].slice(0, 5)} />;
  }
  if (v === "c") return <VariantC isNew={isNew} jobs={await loadTownJobs()} city={CITY} districts={DISTRICTS} />;
  notFound();
}
