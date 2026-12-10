import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { CONSENT_PATH, optionalConsentsToShow } from "@/lib/consent/consent-gate";
import { TermsBody } from "@/components/common/terms-body";
import { PrivacyConsentSummary } from "@/components/common/privacy-consent-summary";
import { MarketingConsentBody } from "@/components/common/marketing-consent-body";
import { LocationTermsBody } from "@/components/common/location-terms-body";
import { ConsentView } from "@/features/consent/consent-view";

export const metadata: Metadata = { title: "약관 동의 | 한평생 바로취업", robots: { index: false } };

/**
 * 필수 동의 화면. 소셜 가입 직후(콜백 → newMemberLandingPath) · 이용약관 동의 기록이 없는 로그인 회원((site)/layout · ConsentGate)이 온다.
 * 이미 동의했거나 동의 칸을 못 읽으면(0121 적용 전) 곧바로 next 로 보낸다 — 저장할 수 없는 화면에 가두지 않게.
 */
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next: nextParam } = await searchParams;
  const landing = loginLandingPath((await headers()).get("user-agent"));
  let next = sanitizeNextPath(nextParam, landing);
  if (next === CONSENT_PATH || next.startsWith(`${CONSENT_PATH}?`) || next.startsWith(`${CONSENT_PATH}/`)) next = landing;
  const user = await requireUser(`${CONSENT_PATH}?next=${encodeURIComponent(next)}`);

  const [profile, isApp] = await Promise.all([getProfileRepository().findById(user.id), isAppRequest()]);
  if (!profile || profile.termsAgreedAt !== null) redirect(next);

  const shown = optionalConsentsToShow({
    marketingConsent: profile.marketingConsent,
    aiConsentAt: profile.aiConsentAt,
    locationConsentAt: profile.locationConsentAt,
  });

  return (
    <ConsentView
      next={next}
      variant={isApp ? "app" : "web"}
      shown={shown}
      docs={{
        terms: <TermsBody />,
        privacy: <PrivacyConsentSummary app={isApp} />,
        marketing: <MarketingConsentBody />,
        location: <LocationTermsBody />,
      }}
    />
  );
}
