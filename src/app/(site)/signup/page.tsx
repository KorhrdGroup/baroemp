import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { getCurrentUser } from "@/lib/auth/session";
import { SignupView } from "@/features/auth/signup-view";

// 계정 화면은 검색에 넣지 않는다.
export const metadata: Metadata = { title: "회원가입 | 한평생 바로취업", robots: { index: false } };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  const next = sanitizeNextPath(sp.next, loginLandingPath((await headers()).get("user-agent")));

  // 이미 로그인한 사용자가 뒤로가기 등으로 들어오면 되돌려보낸다.
  // 프록시에도 같은 검사가 있지만 Mock Mode 에서는 프록시가 인증 검사를
  // 통째로 건너뛰므로, 페이지에서도 한 번 더 막는다.
  const user = await getCurrentUser();
  if (user) redirect(next);

  return <SignupView next={next} />;
}
