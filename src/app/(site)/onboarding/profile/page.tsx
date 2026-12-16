import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { findCareerProfileByUserId, getUserAcquisitionRepository, getUserQualificationRepository } from "@/lib/repositories";
import { headers } from "next/headers";
import { loginLandingPath, sanitizeNextPath } from "@/lib/auth/redirect";
import { OnboardingWizard } from "@/features/onboarding/onboarding-wizard";
import { isAppRequest } from "@/lib/app-shell/is-app";

export const metadata: Metadata = { title: "취업 프로필 입력 | 한평생 바로취업" };

export default async function OnboardingProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; consent?: string; welcome?: string }>;
}) {
  const { next: nextParam, consent, welcome } = await searchParams;
  const next = sanitizeNextPath(nextParam, loginLandingPath((await headers()).get("user-agent")));
  const user = await requireUser(`/onboarding/profile?next=${encodeURIComponent(next)}`);

  const [profile, careerProfile, heldQualifications, inApp, acquisition] = await Promise.all([
    getProfileRepository().findById(user.id),
    findCareerProfileByUserId(user.id),
    getUserQualificationRepository().findByUserId(user.id),
    isAppRequest(),
    // 가입 직후에만 읽는다. 못 읽으면 묻지 않고 넘어간다.
    welcome === "1" ? getUserAcquisitionRepository().findByUserId(user.id).catch(() => null) : null,
  ]);

  /*
    소셜 가입 직후에는 필수 동의 화면(/consent — 이용약관 · 개인정보 + 선택 알림톡 · AI · 위치)을 먼저 거쳐 여기로 온다
    (newMemberLandingPath). 그때 붙는 consent=1 = 동의 화면에서 알림톡 수신을 이미 물었다는 뜻.
  */
  const askedOnConsentScreen = consent === "1";

  return (
    <OnboardingWizard
      careerProfile={careerProfile}
      next={next}
      /* 가입 직후로 들어왔을 때만 "가입이 완료되었어요" 환영 화면을 먼저 보여준다. 마이페이지에서 이어 할 때는 이미 회원이다. */
      justSignedUp={welcome === "1"}
      askSource={Boolean(acquisition) && !acquisition?.selfSourceAt}
      inApp={inApp}
      needsPhone={!profile?.phone}
      /* 이메일은 묻지 않는다(12/11): 이력서 연락용이라 이력서 기본 정보에서 적는다. */
      /* 방금 동의 화면에서 물었으면 마지막 단계에서 또 묻지 않는다(체크하지 않았어도). */
      needsMarketingConsent={!profile?.marketingConsent && !askedOnConsentScreen}
      heldQualificationNames={heldQualifications.map((q) => q.name)}
    />
  );
}
