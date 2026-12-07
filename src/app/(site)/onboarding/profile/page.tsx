import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { findCareerProfileByUserId, getUserQualificationRepository } from "@/lib/repositories";
import { headers } from "next/headers";
import { loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { OnboardingWizard } from "@/features/onboarding/onboarding-wizard";
import { isSyntheticEmail } from "@/lib/auth/social-oauth";
import { MarketingConsentDialog } from "@/features/onboarding/marketing-consent-dialog";

export const metadata: Metadata = { title: "취업 프로필 입력 | 한평생 바로취업" };

export default async function OnboardingProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; consent?: string; welcome?: string }>;
}) {
  const { next: nextParam, consent, welcome } = await searchParams;
  const next = sanitizeNextPath(nextParam, loginLandingPath((await headers()).get("user-agent")));
  const user = await requireUser(`/onboarding/profile?next=${encodeURIComponent(next)}`);

  const [profile, careerProfile, heldQualifications] = await Promise.all([
    getProfileRepository().findById(user.id),
    findCareerProfileByUserId(user.id),
    getUserQualificationRepository().findByUserId(user.id),
  ]);

  /*
    소셜 가입 직후(콜백이 consent=1 을 붙여 보냄)에는 온보딩에 앞서 알림톡 수신 동의를 한 번 묻는다.
    이미 동의한 회원에게는 안 띄운다.
  */
  const askMarketingConsent = consent === "1" && !profile?.marketingConsent;

  return (
    <>
    {askMarketingConsent && <MarketingConsentDialog />}
    <OnboardingWizard
      careerProfile={careerProfile}
      next={next}
      /* 가입 직후로 들어왔을 때만 "가입이 완료되었어요"를 붙인다. 마이페이지에서 이어 할 때는 이미 회원이다. */
      justSignedUp={welcome === "1"}
      needsPhone={!profile?.phone}
      /* 소셜 가입은 이메일이 비어 있거나 합성 주소라, 연락처 단계에서 (선택으로) 함께 묻는다. */
      needsEmail={!profile?.email || isSyntheticEmail(profile.email)}
      initialEmail={profile?.email && !isSyntheticEmail(profile.email) ? profile.email : undefined}
      /* 방금 동의 창으로 물었으면 마지막 단계에서 또 묻지 않는다("나중에 할게요"를 눌렀어도). */
      needsMarketingConsent={!profile?.marketingConsent && !askMarketingConsent}
      heldQualificationNames={heldQualifications.map((q) => q.name)}
    />
    </>
  );
}
