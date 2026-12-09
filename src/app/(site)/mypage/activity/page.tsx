import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppActivity } from "@/features/app-ui/app-activity";

export const metadata: Metadata = { title: "최근 7일 구직활동 | 한평생 바로취업" };

/**
 * 앱 "최근 7일 구직활동" 목록(확정안 activity/page.tsx, 12/9). 앱 홈 구직활동 칸에서 온다.
 * 웹에는 이 화면이 없다(웹 홈에 그 칸이 없다) — 웹으로 열면 마이로.
 */
export default async function ActivityPage() {
  // 웹이면 로그인을 묻기 전에 바로 마이로(웹에는 이 화면이 없다)
  if (!(await isAppRequest())) redirect("/mypage");
  const user = await requireUser("/mypage/activity");
  return <AppActivity userId={user.id} />;
}
