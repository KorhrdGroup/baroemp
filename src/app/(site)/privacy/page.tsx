import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PolicyArticle } from "@/components/common/policy-article";
import { PrivacyPolicyBody } from "@/components/common/privacy-policy-body";

export const metadata: Metadata = pageMetadata({
  title: "개인정보처리방침 | 한평생 바로취업",
  description: "한평생 바로취업이 수집하는 개인정보 항목과 이용 목적, 보관 기간을 안내하는 개인정보처리방침입니다.",
  path: "/privacy",
});

/**
 * 한평생그룹 개인정보처리방침 (hanyouhak.com 시행문서 기반).
 * 유학 서비스 전용 조항(여권/홈스테이/해외 제3자 제공)은 바로취업 서비스의
 * 실제 수집·이용 항목(직업진단/채용정보/지원금 진단/상담)으로 교체했다.
 */
export default function PrivacyPage() {
  return (
    <PolicyArticle title="개인정보처리방침" effectiveDate="2026년 12월 10일">
      <PrivacyPolicyBody />
    </PolicyArticle>
  );
}
