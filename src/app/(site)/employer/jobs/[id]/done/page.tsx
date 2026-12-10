import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { getOwnedJob } from "@/services/employer/employer-job.service";
import { AppBossDone } from "@/features/app-ui/app-boss-done";
import { bossDoneView } from "@/features/app-ui/app-boss-data";

export const metadata: Metadata = { title: "공고 완료 | 사장님" };

/**
 * 앱 공고 올린 뒤 · 고친 뒤 완료 화면(확정안 boss.tsx Posted, 12/10). ?edit=1 이면 고친 뒤.
 * 웹은 저장 뒤 사장님 보드(/employer?saved=)로 가므로 그리로 보낸다.
 */
export default async function EmployerJobDonePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  if (!(await isAppRequest())) redirect(`/employer?saved=${encodeURIComponent(id)}`);
  const { edit } = await searchParams;
  const user = await requireUser(`/employer/jobs/${id}/done`);
  const job = await getOwnedJob(user.id, id);
  if (!job) notFound();
  return <AppBossDone view={bossDoneView(job, edit === "1")} />;
}
