import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { parseMyJobsTab } from "@/lib/app-shell/my-jobs-view";
import { loadAppMyJobs } from "@/services/app-my.service";
import { AppMyJobs } from "@/features/app-ui/app-my-jobs";

export const metadata: Metadata = { title: "내 공고 | 한평생 바로취업" };

/**
 * 앱 찜 · 지원 · 최근 본 공고(확정안 MyJobs, 12/8 3차). 앱 마이 세 칸이 ?tab=saved|applied|viewed 로 연다.
 * 웹에는 이 화면이 없다 — 웹으로 열면 웹에 있는 화면으로 보낸다: 지원한 공고는 웹 마이의 "지원한 공고" 칸, 찜 · 최근 본은 찜한 목록
 * (웹에 최근 본 목록은 없다).
 */
export default async function MyJobsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = parseMyJobsTab((await searchParams).tab);
  const user = await requireUser(`/mypage/jobs?tab=${tab}`);
  if (!(await isAppRequest())) redirect(tab === "applied" ? "/mypage#mypage-applied" : "/mypage/bookmarks");
  const lists = await loadAppMyJobs(user.id);
  return <AppMyJobs lists={lists} tab={tab} />;
}
