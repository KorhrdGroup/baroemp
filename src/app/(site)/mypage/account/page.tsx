import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { AccountForm } from "@/features/profile/account-form";
import { MarketingConsentSwitch } from "@/features/profile/marketing-consent-switch";
import { AiConsentSettingCard } from "@/features/ai-consent/ai-consent-setting";
import { LocationConsentSettingCard } from "@/features/location-consent/location-consent-setting";
import { WithdrawButton } from "@/features/profile/withdraw-button";
import { PageHead } from "@/components/layout/page-head";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { loginMethodName } from "@/lib/app-shell/my-view";
import { getVerifiedPointPhone } from "@/services/app-my.service";
import { AppAccount, AppAccountUnavailable } from "@/features/app-ui/app-account";

export const metadata: Metadata = { title: "내 정보 | 한평생 바로취업" };

/**
 * 내 정보 - 이름 · 휴대전화 · 이메일, 마케팅 정보 받기, 탈퇴.
 * 희망 조건(취업 프로필)과 나눠 둔다: 희망 조건을 채우기 전에도 연락처를 고치거나 탈퇴할 수 있어야 한다.
 */
export default async function MyPageAccountPage({ searchParams }: { searchParams: Promise<{ withdraw?: string }> }) {
  const user = await requireUser("/mypage/account");
  const inApp = await isAppRequest();
  const [profile, verifiedPhone] = await Promise.all([
    inApp ? getProfileRepository().findById(user.id).catch(() => null) : getProfileRepository().findById(user.id),
    inApp ? getVerifiedPointPhone(user.id) : Promise.resolve(undefined),
  ]);

  /*
    앱은 확정안 모양(features/app-ui/app-account.tsx) — 저장 · 탈퇴 액션은 아래 웹 화면과 같다.
    ?withdraw=1: 앱 설정의 "회원 탈퇴"가 탈퇴 시트를 바로 열 때.
  */
  if (inApp) {
    if (!profile) return <AppAccountUnavailable />;
    return (
      <AppAccount
        profile={{ name: profile.name ?? "", phone: profile.phone ?? "", email: profile.email ?? "", marketingConsent: profile.marketingConsent }}
        loginMethod={loginMethodName(user.socialProvider)}
        verifiedPhone={verifiedPhone}
        withdraw={(await searchParams).withdraw === "1"}
      />
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl px-4.5 py-10 lg:px-8">
        <p className="text-body-3 font-medium text-slate-600">프로필 정보를 불러올 수 없습니다. 잠시 후 다시 시도해주세요.</p>
      </div>
    );
  }

  return (
    <div className="draft3-theme page-fill flex flex-1 flex-col">
      <PageHead
        crumbs={[{ label: "마이페이지", href: "/mypage" }, { label: "내 정보" }]}
        title="내 정보"
        description="연락받을 정보와 소식 받기를 고칠 수 있어요."
      />
      <div className="flex-1 bg-baro-page">
        <div className="mx-auto max-w-3xl space-y-5 px-4.5 pt-10 pb-20 lg:px-8">
          <div className="rounded-card bg-white p-6 sm:p-8">
            <AccountForm profile={profile} />
          </div>

          <div className="flex items-center gap-4 rounded-card bg-white p-6 sm:px-8">
            <div className="min-w-0 flex-1">
              <p id="account-marketing" className="text-body-1 font-semibold text-slate-900">
                마케팅 정보 · 알림톡 받기
              </p>
              <p className="mt-0.5 text-body-2 font-medium break-keep text-slate-600">
                지원금 · 교육 · 서비스 소식을 카카오톡으로 받아요.
              </p>
            </div>
            <MarketingConsentSwitch initial={profile.marketingConsent} labelledBy="account-marketing" />
          </div>

          {/* 외부 AI 전송 동의 상태 · 철회(애플 심사 5.1.2(i)). 동의는 AI 단추를 처음 누를 때 받는다. */}
          <AiConsentSettingCard initialConsentAt={profile.aiConsentAt ?? null} />

          {/* 위치기반서비스 이용약관 동의 · 철회(위치정보법). 동의는 지도 "내 위치"를 처음 누를 때도 받는다. */}
          <LocationConsentSettingCard initialOn={Boolean(profile.locationConsentAt)} />

          {/* 구직자가 "이 사장님 공고 안 보기"로 차단한 사장님 관리(설계 4-2 · 정책 14) */}
          <Link href="/mypage/blocked" className="flex items-center gap-4 rounded-card bg-white p-6 sm:px-8">
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold text-slate-900">차단한 사장님</span>
              <span className="mt-0.5 block text-body-2 font-medium break-keep text-slate-600">
                공고를 안 보기로 한 사장님을 보고 차단을 풀 수 있어요.
              </span>
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-slate-400" />
          </Link>

          {/* 되돌릴 수 없는 일이라 카드 밖 오른쪽 아래에 작게 떨어뜨려 둔다. */}
          <div className="flex justify-end pt-2">
            <WithdrawButton />
          </div>
        </div>
      </div>
    </div>
  );
}
