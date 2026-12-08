import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { AppAttendance } from "@/features/app-ui/app-attendance";

export const metadata: Metadata = { title: "출석 체크 | 한평생 바로취업" };

/**
 * 앱 출석 체크(확정안 attendance.tsx, 12/8 3차): 오리 · 오늘 출석 · 이번 주 도장 · 이번 달 달력.
 * 웹에는 이 화면이 없다 — 웹으로 열면 내 교육포인트(출석 내역이 적립 내역에 있다)로. 교육포인트를 꺼 두었으면(POINTS_HIDDEN) 마이로.
 */
export default async function AttendancePage() {
  const user = await requireUser("/mypage/attendance");
  if (!(await pointsVisible())) redirect("/mypage");
  if (!(await isAppRequest())) redirect("/mypage/points");
  return <AppAttendance userId={user.id} />;
}
