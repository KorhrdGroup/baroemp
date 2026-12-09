import { notFound } from "next/navigation";
import { BossApp } from "../../boss";

/** 확정안 사장님 모드(12/8). 마이 맨 위 "사장님 모드로 바꾸기"로 들어온다. ?tab= home · jobs · applicants · more · new · biz · done(공고 올린 뒤) · alerts(사장님 알림) */
export default async function Page({ params, searchParams }: { params: Promise<{ v: string }>; searchParams: Promise<{ tab?: string; cat?: string; job?: string; edit?: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  const { tab = "home", cat, job, edit } = await searchParams;
  return <BossApp key={`${tab}-${cat ?? ""}-${edit ?? ""}`} tab={tab} cat={cat} job={job} edit={edit} />;
}
