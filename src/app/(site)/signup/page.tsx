import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { getCurrentUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { SignupView } from "@/features/auth/signup-view";
import { TermsBody } from "@/components/common/terms-body";
import { PrivacyConsentSummary } from "@/components/common/privacy-consent-summary";
import { MarketingConsentBody } from "@/components/common/marketing-consent-body";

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

  /*
    앱(웹뷰)은 약관 "보기"를 새 창으로 열면 앱 껍데기가 휴대폰 브라우저로 넘겨 앱 밖 웹 화면이 뜬다.
    그래서 앱에는 약관 글을 넘겨 가입 화면 안에서 펼친다(/consent 와 같은 방식). 웹은 지금처럼 팝업 창.
  */
  const docs = (await isAppRequest())
    ? { terms: <TermsBody />, privacy: <PrivacyConsentSummary app />, marketing: <MarketingConsentBody /> }
    : undefined;

  return <SignupView next={next} docs={docs} />;
}
