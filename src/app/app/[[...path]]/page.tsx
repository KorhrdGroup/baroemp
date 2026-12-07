import { notFound, redirect } from "next/navigation";

/*
  앱 확정안 짧은 주소(12/7, draft/app-home 가지에만). /app → /zz-home/final, /app/my → /zz-home/final/my 처럼
  같은 뒷주소 · 물음표 값(?who=new 등)을 그대로 붙여 확정안으로 넘긴다. A · B · C 시안 쪽은 이 주소로 열리지 않는다.
  운영(production)에서는 zz-home 처럼 없는 화면.
*/
export default async function Page({ params, searchParams }: { params: Promise<{ path?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const { path = [] } = await params;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    // Vercel 공유 링크 값은 들어올 때 이미 처리되므로 넘기지 않는다
    if (k === "_vercel_share" || v === undefined) continue;
    for (const one of Array.isArray(v) ? v : [v]) qs.append(k, one);
  }
  const tail = path.map(encodeURIComponent).join("/");
  redirect(`/zz-home/final${tail ? `/${tail}` : ""}${qs.size ? `?${qs}` : ""}`);
}
