import type { Metadata } from "next";
import { PolicyArticle } from "@/components/common/policy-article";
import { MarketingConsentBody } from "@/components/common/marketing-consent-body";

export const metadata: Metadata = {
  title: "마케팅 정보·알림톡 수신 동의 | 한평생 바로취업",
  // 가입 · 내 정보에서 여는 동의 내용이라 검색에 보일 필요가 없다.
  robots: { index: false },
};

/**
 * [선택] 마케팅 정보·알림톡 수신 동의의 내용.
 * 가입 화면의 "보기", 마이페이지 내 정보, 소셜 가입 직후 동의 창에서 연다.
 * 광고성 정보를 보내려면 누가·무엇을·어떻게 보내고 어떻게 철회하는지를 동의 전에 보여줘야 한다.
 * 맞춤 공고 알림은 이 동의와 따로다 - 회원이 마이페이지 "알림"에서 직접 켜고 지역·직종을 고르는 알림(job_alert_settings).
 */
export default function MarketingConsentPage() {
  return (
    <PolicyArticle title="마케팅 정보·알림톡 수신 동의 (선택)" effectiveDate="2026년 9월 2일">
      <MarketingConsentBody />
    </PolicyArticle>
  );
}
