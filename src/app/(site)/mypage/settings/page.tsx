import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { loginMethodName } from "@/lib/app-shell/my-view";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { getVerifiedPointPhone } from "@/services/app-my.service";
import { AppSettings } from "@/features/app-ui/app-settings";
import { readAiConsentAt } from "@/features/ai-consent/ai-consent.server";

export const metadata: Metadata = { title: "설정 | 한평생 바로취업" };

/**
 * 앱 설정(확정안 Settings, 12/8 3차). 앱 마이 머리 톱니가 연다.
 * 웹에는 설정 화면이 없다 — 웹으로 열면 같은 일(내 정보 · 탈퇴)을 하는 내 정보로 보낸다.
 */
export default async function SettingsPage() {
  const user = await requireUser("/mypage/settings");
  if (!(await isAppRequest())) redirect("/mypage/account");
  const [phone, showPoints, aiConsentAt] = await Promise.all([
    getVerifiedPointPhone(user.id),
    pointsVisible(),
    // 못 읽으면 줄을 빼지 않고 "동의 안 함"으로 둔다(철회 단추만 안 보인다)
    readAiConsentAt(user.id).catch(() => null),
  ]);
  return (
    <AppSettings
      loginMethod={loginMethodName(user.socialProvider)}
      verified={phone === undefined ? undefined : phone !== null}
      verifyHref={showPoints ? "/mypage/points" : "/mypage/account"}
      aiConsentAt={aiConsentAt}
      // 위치기반서비스 동의 — getCurrentUser 가 같은 읽기로 가져온 값(칸을 못 읽었으면 이 기기 저장을 화면이 본다)
      locationConsentOn={Boolean(user.locationConsentAt)}
    />
  );
}
